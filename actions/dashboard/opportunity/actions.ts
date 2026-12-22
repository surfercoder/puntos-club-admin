'use server';

import { revalidatePath } from 'next/cache';

import { requireUser } from '@/lib/auth/require-user';
import { isAdmin } from '@/lib/auth/roles';
import { cleanFormData, fromErrorToActionState, toActionState, type ActionState } from '@/lib/error-handler';
import { AppError } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { OpportunityUpdateSchema } from '@/schemas/opportunity.schema';

/** Detecta oportunidades nuevas (ver la RPC). Si falla, el detector muestra las que ya había. */
export async function detectOpportunities(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('detect_opportunities');
  if (error) console.error('[detect_opportunities]', error);
}

/** Seguimiento de una oportunidad: estado, responsable, contactos y observaciones. */
export async function updateOpportunityAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser();
    if (!isAdmin(user)) throw new AppError('db.forbidden');

    const parsed = OpportunityUpdateSchema.safeParse(cleanFormData(formData));
    if (!parsed.success) return await fromErrorToActionState(parsed.error);

    const { id, ...fields } = parsed.data;
    const supabase = await createClient();
    const { error } = await supabase
      .from('opportunity')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;

    revalidatePath('/dashboard/opportunities', 'layout');
    return await toActionState('opportunityUpdated');
  } catch (error) {
    return await fromErrorToActionState(error);
  }
}
