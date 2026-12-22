'use server';

import { revalidatePath } from 'next/cache';

import { requireUser } from '@/lib/auth/require-user';
import { isAdmin } from '@/lib/auth/roles';
import { cleanFormData, fromErrorToActionState, toActionState, type ActionState } from '@/lib/error-handler';
import { AppError } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { OwnerProfileSchema } from '@/schemas/organization.schema';
import type { OwnerProfile } from '@/types/owner-profile';

const AR_YEAR_MONTH = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric',
  month: '2-digit',
});

/** Primer día del mes en Argentina. ponytail: -03:00 fijo, AR no tiene horario de verano. */
function monthStartAR(now = new Date()): string {
  return `${AR_YEAR_MONTH.format(now)}-01T00:00:00-03:00`;
}

/**
 * Todo lo que muestra la ficha del owner. Solo el superadmin: es una server
 * action exportada, así que el chequeo va acá y no solo en la página.
 * Operaciones = ventas + canjes no cancelados, igual que las alertas de baja utilización.
 */
export async function getOwnerProfile(id: number): Promise<OwnerProfile | null> {
  if (!isAdmin(await requireUser())) return null;
  const supabase = await createClient();
  const since = monthStartAR();
  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);

  const [org, owner, address, crm, beneficiaries, sales, redemptions, rewards, branches, cashiers, lastSale, lastRedemption, history] =
    await Promise.all([
      supabase
        .from('organization')
        .select('id, name, industry, logo_url, plan, previous_plan, plan_changed_at, published_at, hidden_by_admin, contact_email, contact_phone, business_name, tax_id, creation_date, branch(phone)')
        .eq('id', id)
        .maybeSingle(),
      supabase
        .from('app_user')
        .select('id, first_name, last_name, email, role:user_role!inner(name)')
        .eq('organization_id', id)
        .eq('role.name', 'owner')
        .order('id')
        .limit(1)
        .maybeSingle(),
      supabase
        .from('address')
        .select('street, number, city, state, zip_code')
        .eq('organization_id', id)
        .order('id')
        .limit(1)
        .maybeSingle(),
      // Si la migración organization_crm no corrió, la ficha sale igual sin estos dos datos.
      supabase.from('organization_crm').select('account_manager, internal_notes').eq('organization_id', id).maybeSingle(),
      count(supabase.from('beneficiary_organization').select('id', { count: 'exact', head: true }).eq('organization_id', id)),
      count(
        supabase.from('purchase').select('id', { count: 'exact', head: true })
          .eq('organization_id', id).neq('status', 'cancelled').gte('purchase_date', since),
      ),
      count(
        supabase.from('redemption').select('id', { count: 'exact', head: true })
          .eq('organization_id', id).neq('status', 'cancelled').gte('redemption_date', since),
      ),
      count(supabase.from('product').select('id', { count: 'exact', head: true }).eq('organization_id', id)),
      count(supabase.from('branch').select('id', { count: 'exact', head: true }).eq('organization_id', id).eq('active', true)),
      count(
        supabase.from('app_user').select('id, role:user_role!inner(name)', { count: 'exact', head: true })
          .eq('organization_id', id).eq('role.name', 'cashier').eq('active', true),
      ),
      supabase.from('purchase').select('purchase_date').eq('organization_id', id).neq('status', 'cancelled')
        .order('purchase_date', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('redemption').select('redemption_date').eq('organization_id', id).neq('status', 'cancelled')
        .order('redemption_date', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('opportunity')
        .select('id, category, status, assigned_to, last_contact_at, notes, detected_at')
        .eq('organization_id', id)
        .order('detected_at', { ascending: false })
        .limit(20),
    ]);

  if (!org.data) return null;
  const { branch, ...organization } = org.data as typeof org.data & { branch: { phone: string | null }[] };
  const lastOps = [lastSale.data?.purchase_date, lastRedemption.data?.redemption_date].filter(Boolean) as string[];

  return {
    organization,
    branchPhone: branch.find((b) => b.phone)?.phone ?? null,
    owner: owner.data ? { id: owner.data.id, first_name: owner.data.first_name, last_name: owner.data.last_name, email: owner.data.email } : null,
    address: address.data ?? null,
    crm: crm.data ?? { account_manager: null, internal_notes: null },
    usage: {
      beneficiaries,
      operations: sales + redemptions,
      rewards,
      redemptions,
      branches,
      cashiers,
      lastOperation: lastOps.sort().at(-1) ?? null,
    },
    history: history.data ?? [],
  };
}

/** Edición de la ficha: owner, contacto, comercial, domicilio, facturación y datos internos. */
export async function updateOwnerProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser();
    if (!isAdmin(user)) throw new AppError('db.forbidden');

    const raw = cleanFormData(formData);
    const orgId = Number(raw.organization_id);
    const ownerId = Number(raw.owner_id);
    if (!Number.isInteger(orgId) || orgId <= 0) throw new AppError('db.invalidValue');

    const parsed = OwnerProfileSchema.safeParse(raw);
    if (!parsed.success) return await fromErrorToActionState(parsed.error);
    const { first_name, last_name, street, number, city, state, zip_code, internal_notes, account_manager, ...orgFields } = parsed.data;

    const supabase = await createClient();

    const { error: orgError } = await supabase.from('organization').update(orgFields).eq('id', orgId);
    if (orgError) {
      if (orgError.code === '23505') throw new AppError('organization.nameTaken');
      throw orgError;
    }

    if (Number.isInteger(ownerId) && ownerId > 0) {
      const { error } = await supabase
        .from('app_user')
        .update({ first_name, last_name })
        .eq('id', ownerId)
        .eq('organization_id', orgId);
      if (error) throw error;
    }

    const address = { street, number, city, state, zip_code };
    const { data: existing } = await supabase
      .from('address')
      .select('id, street, number, city, state, zip_code')
      .eq('organization_id', orgId)
      .order('id')
      .limit(1)
      .maybeSingle();
    const changed = existing
      ? (Object.keys(address) as (keyof typeof address)[]).some((k) => (existing[k] ?? '') !== address[k])
      : Object.values(address).some(Boolean);
    if (changed) {
      // Escrito a mano: las coordenadas de Google ya no corresponden a esta dirección.
      const row = { ...address, place_id: null, latitude: null, longitude: null };
      const { error } = existing
        ? await supabase.from('address').update(row).eq('id', existing.id)
        : await supabase.from('address').insert({ ...row, organization_id: orgId });
      if (error) throw error;
    }

    const { error: crmError } = await supabase
      .from('organization_crm')
      .upsert({ organization_id: orgId, internal_notes, account_manager, updated_at: new Date().toISOString() });
    if (crmError) throw crmError;

    revalidatePath(`/dashboard/organization/${orgId}`);
    return await toActionState('ownerProfileUpdated');
  } catch (error) {
    return await fromErrorToActionState(error);
  }
}
