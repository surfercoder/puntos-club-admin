import type { createAdminClient } from '@/lib/supabase/admin';

type AdminClient = ReturnType<typeof createAdminClient>;

export type Coupon = { id: number; code: string; percent_off: number; ends_on: string };

/** Fecha de hoy en Argentina (YYYY-MM-DD): las ventanas del cupón son días locales. */
function todayAR(now: Date): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
}

/**
 * Cupón que el owner puede usar para `plan`, o la clave de error de `Errors.coupon`.
 * `organizationId` null = onboarding: el club todavía no existe y no pudo usarlo.
 */
export async function findUsableCoupon(
  admin: AdminClient,
  rawCode: string,
  plan: string,
  organizationId: number | null,
  now: Date = new Date()
): Promise<{ coupon: Coupon } | { error: 'coupon.invalid' | 'coupon.wrongPlan' | 'coupon.alreadyUsed' }> {
  const { data: row } = await admin
    .from('coupon')
    .select('id, code, percent_off, plans, starts_on, ends_on')
    .eq('code', rawCode.trim().toUpperCase())
    .maybeSingle();

  const today = todayAR(now);
  if (!row || today < row.starts_on || today > row.ends_on) return { error: 'coupon.invalid' };
  if (!(row.plans as string[]).includes(plan)) return { error: 'coupon.wrongPlan' };

  if (organizationId) {
    // coupon_id se escribe recién al autorizar: un checkout abandonado no lo gasta.
    const { count } = await admin
      .from('subscription')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId)
      .eq('coupon_id', row.id);
    if (count) return { error: 'coupon.alreadyUsed' };
  }

  return { coupon: { id: row.id, code: row.code, percent_off: row.percent_off, ends_on: row.ends_on } };
}

/** El descuento corre hasta "Válido hasta" inclusive: corta a las 00:00 AR del día siguiente. */
export function couponEndsAt(endsOn: string): Date {
  return new Date(Date.parse(`${endsOn}T00:00:00-03:00`) + 864e5);
}

/** external_reference = "userId|plan" o "userId|plan|couponId". */
export function couponIdFromExternalRef(externalRef: string | null | undefined): number | null {
  const id = Number(externalRef?.split('|')[2]);
  return Number.isInteger(id) && id > 0 ? id : null;
}
