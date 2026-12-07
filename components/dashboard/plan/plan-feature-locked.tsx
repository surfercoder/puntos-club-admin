import { ArrowRight, Crown, Lock } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { createClient } from '@/lib/supabase/server';
import { PLAN_NAME_KEY, PLAN_ORDER } from '@/lib/plans/config';
import type { PlanFlagKey, PlanType } from '@/types/plan';

/** El plan más bajo que trae el flag, leído de plan_limits: si los socios lo mueven, el cartel lo sigue. */
async function lowestPlanWith(feature: PlanFlagKey): Promise<PlanType | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('plan_limits')
    .select('plan')
    .eq('feature', feature)
    .eq('limit_value', 1);
  const plans = new Set((data ?? []).map((row) => row.plan));
  return PLAN_ORDER.find((plan) => plans.has(plan)) ?? null;
}

/**
 * Feature preview: lo que ve una org cuyo plan no incluye `feature`.
 * `children` es una maqueta estática con datos ficticios del tamaño de la
 * funcionalidad real — nunca datos de la org. Se desenfoca y no recibe foco.
 * Server component: quien lo usa ya resolvió el flag con hasPlanFeature, así
 * que al contratar el plan la pantalla real reemplaza a esta sola.
 */
export async function PlanFeatureLocked({
  feature,
  children,
}: {
  feature: PlanFlagKey;
  children: React.ReactNode;
}) {
  const [t, tStep, tNav, plan] = await Promise.all([
    getTranslations('Dashboard.plan.featurePreview'),
    getTranslations('Onboarding.step3'),
    getTranslations('Navigation'),
    lowestPlanWith(feature),
  ]);

  return (
    <section className="isolate grid overflow-hidden rounded-xl">
      <div aria-hidden inert className="pointer-events-none select-none blur-[5px] [grid-area:1/1]">
        {children}
      </div>

      <div className="grid place-items-center bg-background/30 p-4 [grid-area:1/1]">
        <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-7 text-center shadow-xl">
          <span className="grid size-12 place-items-center rounded-full bg-brand-violet/10 text-brand-violet">
            <Lock className="size-5" />
          </span>
          <p className="text-xs font-medium uppercase tracking-wide text-brand-violet">
            {tStep(`features.${feature}`)}
          </p>
          <h2 className="text-lg font-bold">
            {plan ? t('title', { plan: tNav(PLAN_NAME_KEY[plan]) }) : t('titleFallback')}
          </h2>
          <p className="text-sm text-muted-foreground">{t(`benefits.${feature}`)}</p>
          <Link
            href="/dashboard/settings/plan"
            className="mt-1 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[linear-gradient(90deg,#7C3AED_0%,#FF4573_100%)] px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            <Crown className="size-4" />
            {t('cta')}
          </Link>
          <Link
            href="/planes"
            className="inline-flex items-center gap-1 text-sm font-medium text-brand-violet hover:underline"
          >
            {t('allFeatures')}
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
