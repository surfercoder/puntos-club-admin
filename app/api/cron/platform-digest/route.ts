import { type NextRequest, NextResponse } from 'next/server';

import { dataTable, esc } from '@/lib/email-template';
import { sendPlatformAlert } from '@/lib/platform-alerts';
import { PLAN_FEATURE_LABELS } from '@/lib/plans/config';
import { createAdminClient } from '@/lib/supabase/admin';
import type { OrganizationUsageSummary, PlanFeatureKey } from '@/types/plan';

const DAY = 24 * 60 * 60 * 1000;
/** Con cuánta anticipación avisar que se termina el 50% OFF. */
const PROMO_NOTICE_DAYS = 30;

/**
 * Resumen diario a los socios (vercel.json): promos del 50% por vencer y
 * oportunidades comerciales (orgs cerca del tope del plan, trials vendiendo).
 * Sin novedades no se manda nada.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const now = Date.now();
  // Un resumen con secciones faltantes parece "sin novedades": mejor fallar.
  const fail = (err: unknown) => {
    console.error('[cron/platform-digest]', err);
    return NextResponse.json({ error: 'query failed' }, { status: 500 });
  };
  const { data: orgs, error } = await admin.from('organization').select('id, name, plan, promo_ends_at');
  if (error) return fail(error);
  const nameOf = new Map((orgs ?? []).map((o) => [o.id, o.name as string]));

  const promos = (orgs ?? [])
    .filter((o) => o.plan !== 'trial' && o.promo_ends_at)
    .filter((o) => {
      const end = new Date(o.promo_ends_at).getTime();
      return end >= now && end <= now + PROMO_NOTICE_DAYS * DAY;
    })
    .map((o) => ({
      label: esc(o.name),
      value: `${esc(o.plan)} · vence ${new Date(o.promo_ends_at).toLocaleDateString('es-AR')}`,
    }));

  // ponytail: un RPC por org; con cientos de orgs pasar a una sola query en SQL.
  const usage = await Promise.all(
    (orgs ?? []).map(async (o) => ({
      o,
      ...(await admin.rpc('get_organization_usage_summary', { org_id: o.id })),
    }))
  );
  const usageError = usage.find((u) => u.error)?.error;
  if (usageError) return fail(usageError);
  const nearLimit = usage
    .map(({ o, data }) => {
      const warn = ((data as OrganizationUsageSummary | null)?.features ?? []).filter((f) => f.should_warn);
      if (!warn.length) return null;
      const detail = warn
        .map(
          (f) => `${PLAN_FEATURE_LABELS[f.feature as PlanFeatureKey] ?? f.feature} ${f.current_usage}/${f.limit_value}`
        )
        .join(', ');
      return { label: esc(o.name), value: `${esc(o.plan)} · ${esc(detail)}` };
    })
    .filter((r) => r !== null);

  const trialIds = (orgs ?? []).filter((o) => o.plan === 'trial').map((o) => o.id);
  const { data: sales, error: salesError } = trialIds.length
    ? await admin
        .from('purchase')
        .select('organization_id')
        .in('organization_id', trialIds)
        .eq('status', 'active')
        .gte('created_at', new Date(now - DAY).toISOString())
    : { data: [], error: null };
  if (salesError) return fail(salesError);
  const salesByOrg = new Map<number, number>();
  for (const s of sales ?? []) salesByOrg.set(s.organization_id, (salesByOrg.get(s.organization_id) ?? 0) + 1);
  const activeTrials = [...salesByOrg].map(([id, n]) => ({
    label: esc(nameOf.get(id) ?? `#${id}`),
    value: `${n} venta${n === 1 ? '' : 's'} en las últimas 24 h`,
  }));

  const sections = [
    ['Promo 50% por vencer (próximos 30 días)', promos],
    ['Clubes cerca del tope del plan', nearLimit],
    ['Clubes en Trial con ventas', activeTrials],
  ] as const;
  const body = sections
    .filter(([, rows]) => rows.length)
    .map(([title, rows]) => `<p style="font-weight:600;margin:24px 0 8px">${title}</p>${dataTable([...rows])}`)
    .join('');

  if (body) {
    await sendPlatformAlert(
      `Resumen diario: ${new Date(now).toLocaleDateString('es-AR')}`,
      'Resumen comercial del día',
      'Vencimientos y oportunidades comerciales.',
      body
    );
  }

  return NextResponse.json({
    promos: promos.length,
    nearLimit: nearLimit.length,
    activeTrials: activeTrials.length,
  });
}
