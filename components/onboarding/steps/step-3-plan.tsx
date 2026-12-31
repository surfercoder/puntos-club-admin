'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { PlanCards, type PlanLimitsByPlan } from '@/components/plan/plan-cards';
import {
  PLAN_CARD_ORDER,
  planButtonColorMap,
  planColor,
} from '@/lib/plans/config';
import { getAllPlanLimitsAction } from '@/actions/dashboard/usage/actions';
import type { PlanType } from '@/types/plan';

interface Step3Props {
  onNext: (plan: string) => void;
  initialPlan?: string;
}

/** Primer paso: solo se elige. El pago de Advance/Pro sale al terminar Negocio (ver startCheckout). */
export function Step3Plan({ onNext, initialPlan = 'trial' }: Step3Props) {
  const t = useTranslations('Onboarding.step3');
  // initialPlan viene de localStorage: puede traer un id de una versión vieja.
  const [selected, setSelected] = useState<PlanType>(
    () => PLAN_CARD_ORDER.find((plan) => plan === initialPlan) ?? PLAN_CARD_ORDER[0]
  );
  const [planLimits, setPlanLimits] = useState<PlanLimitsByPlan | null>(null);

  useEffect(() => {
    getAllPlanLimitsAction().then((data) => {
      if (data) setPlanLimits(data);
    });
  }, []);

  return (
    <div className="space-y-6">
      <PlanCards limits={planLimits} selected={selected} onSelect={setSelected} />

      <p className="text-center text-xs text-muted-foreground">
        {t('allPlansInclude')} {t('changePlanAnytime')}
      </p>

      <div className="pt-2">
        <Button
          type="button"
          className={cn('w-full', planButtonColorMap[planColor(selected)])}
          onClick={() => onNext(selected)}
        >
          {t('continueWith', { plan: t(`${selected}Plan`) })}
        </Button>
      </div>
    </div>
  );
}

/** Email del pagador y cupón: van en Negocio, que es donde se sale a Mercado Pago. */
export function PaymentFields({ payerEmail, couponCode, onPayerEmailChange, onCouponCodeChange }: {
  payerEmail: string;
  couponCode: string;
  onPayerEmailChange: (value: string) => void;
  onCouponCodeChange: (value: string) => void;
}) {
  const t = useTranslations('Onboarding.step3');
  return (
    <div className="space-y-1.5 rounded-xl border p-4">
      <Label htmlFor="payer-email">{t('payerEmailLabel')}</Label>
      <Input
        id="payer-email"
        type="email"
        inputMode="email"
        autoComplete="email"
        value={payerEmail}
        onChange={(e) => onPayerEmailChange(e.target.value)}
        placeholder={t('payerEmailPlaceholder')}
      />
      <p className="text-xs text-muted-foreground">{t('payerEmailHelp')}</p>
      <Label htmlFor="coupon-code" className="pt-2">{t('couponLabel')}</Label>
      <Input
        id="coupon-code"
        autoCapitalize="characters"
        value={couponCode}
        onChange={(e) => onCouponCodeChange(e.target.value.toUpperCase())}
        placeholder={t('couponPlaceholder')}
      />
      <p className="pt-1 text-xs text-muted-foreground">{t('securePayment')}</p>
    </div>
  );
}
