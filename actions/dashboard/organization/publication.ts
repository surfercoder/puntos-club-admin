'use server';

import { getActiveOrgIdFilter } from '@/lib/auth/get-active-org-id';
import { requireUser } from '@/lib/auth/require-user';
import { errorText, translateError } from '@/lib/error-handler';
import { createClient } from '@/lib/supabase/server';

/**
 * Publica el club activo. Si no cumple los requisitos, el trigger
 * guard_organization_publication lo frena con PUBLISH_REQUIREMENTS_NOT_MET:
 * la validación no depende de lo que muestre la tarjeta.
 */
export async function publishOrganization(): Promise<{ error: string | null }> {
  const user = await requireUser();
  const orgId = await getActiveOrgIdFilter(user);
  if (!orgId) return { error: await errorText('db.forbidden') };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('organization')
    .update({ published_at: new Date().toISOString() })
    .eq('id', orgId)
    .select('id')
    .maybeSingle();

  if (error) return { error: await translateError(error) };
  if (!data) return { error: await errorText('db.forbidden') };
  return { error: null };
}
