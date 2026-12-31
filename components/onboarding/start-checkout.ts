import { LS_MP_PREAPPROVAL_ID, LS_PLAN } from '@/lib/onboarding-storage';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Crea la suscripción y devuelve la URL de Mercado Pago, o un error para mostrar.
 * Necesita sesión (el webhook identifica al owner por user.id), por eso no puede ir en el paso 1.
 */
export async function startCheckout(
  plan: string,
  payerEmail: string,
  couponCode: string,
  t: (key: 'payerEmailInvalid' | 'paymentInitError') => string,
): Promise<{ initPoint: string } | { error: string }> {
  const trimmedPayerEmail = payerEmail.trim();
  if (!EMAIL_REGEX.test(trimmedPayerEmail)) return { error: t('payerEmailInvalid') };

  const res = await fetch('/api/mercadopago/create-subscription', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      planId: plan,
      payerEmail: trimmedPayerEmail,
      couponCode: couponCode.trim() || undefined,
    }),
  });

  type Body = { initPoint?: string; preapprovalId?: string; error?: string };
  if (!res.ok) {
    const failed = await res.json().catch(() => ({})) as Body;
    return { error: failed.error ?? t('paymentInitError') };
  }
  const data = await res.json() as Body;
  if (!data.initPoint) return { error: data.error ?? t('paymentInitError') };

  if (data.preapprovalId) localStorage.setItem(LS_MP_PREAPPROVAL_ID, data.preapprovalId);
  localStorage.setItem(LS_PLAN, plan);
  return { initPoint: data.initPoint };
}
