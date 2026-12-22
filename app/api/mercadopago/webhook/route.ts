'use server';

import crypto from 'crypto';
import { type NextRequest, NextResponse } from 'next/server';
import { PreApproval } from 'mercadopago/dist/clients/preApproval';
import { Invoice } from 'mercadopago/dist/clients/invoice';
import type { PreApprovalResponse } from 'mercadopago/dist/clients/preApproval/commonTypes';
import { getMercadoPagoClient, PLAN_CONFIG, type PlanId } from '@/lib/mercadopago/client';
import { activateSubscription } from '@/lib/mercadopago/activate-subscription';
import { createAdminClient } from '@/lib/supabase/admin';
import { errorText } from '@/lib/error-handler';
import { changeOrgPlan, sendPlatformAlert } from '@/lib/platform-alerts';
import { dataTable, esc } from '@/lib/email-template';

/**
 * Mercado Pago sends webhook notifications for subscription events.
 * Docs: https://www.mercadopago.com.ar/developers/es/docs/your-integrations/notifications/webhooks
 *
 * Expected events:
 *  - subscription_preapproval: status changes (authorized, paused, cancelled)
 *  - subscription_authorized_payment: payment was processed
 */

// Map MP subscription status to our internal status.
const statusMap: Record<string, string> = {
  authorized: 'authorized',
  pending: 'pending',
  paused: 'paused',
  cancelled: 'cancelled',
};

/**
 * Authenticates the request as a genuine MercadoPago webhook by validating the
 * HMAC-SHA256 signature in the `x-signature` header. When no webhook secret is
 * configured (e.g. local/dev), verification is skipped and the request is
 * treated as valid.
 */
function authenticateMercadoPagoWebhook(request: NextRequest): { valid: boolean } {
  const xSignature = request.headers.get('x-signature');
  const xRequestId = request.headers.get('x-request-id');
  const webhookSecret = process.env.MP_WEBHOOK_SECRET;

  if (webhookSecret && xSignature) {
    // Parse ts and v1 from the x-signature header (format: "ts=<ts>,v1=<hash>")
    const parts = Object.fromEntries(
      xSignature.split(',').map((part) => {
        const [key, ...rest] = part.trim().split('=');
        return [key, rest.join('=')];
      })
    );
    const ts = parts.ts;
    const v1 = parts.v1;

    // data.id is sent by MercadoPago as a query parameter
    const dataId = request.nextUrl.searchParams.get('data.id') ?? request.nextUrl.searchParams.get('id') ?? /* c8 ignore next */ '';

    // Build the manifest string and compute HMAC-SHA256
    const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
    const hmac = crypto.createHmac('sha256', webhookSecret).update(manifest).digest('hex');

    if (hmac !== v1) {
      return { valid: false };
    }
  }

  return { valid: true };
}

export async function POST(request: NextRequest) {
  try {
    // Verify the request comes from MP before doing any privileged work
    if (!authenticateMercadoPagoWebhook(request).valid) {
      return NextResponse.json({ error: await errorText('subscription.invalidSignature') }, { status: 401 });
    }

    const body = await request.json() as {
      type?: string;
      action?: string;
      data?: { id?: string };
    };

    // MP sends different payload shapes. Normalize the subscription id.
    const eventType = body.type ?? '';
    const preapprovalId = body.data?.id;

    if (!preapprovalId) {
      return NextResponse.json({ received: true });
    }

    // We only care about subscription state changes
    if (eventType !== 'subscription_preapproval' && eventType !== 'subscription_authorized_payment') {
      return NextResponse.json({ received: true });
    }

    const mp = getMercadoPagoClient();

    // En los cobros data.id es el del cobro (authorized payment), no el de la
    // preapproval. Rechazado = "pago vencido" mientras MP reintenta, antes de pausar.
    if (eventType === 'subscription_authorized_payment') {
      const invoice = await new Invoice(mp).get({ id: preapprovalId });
      const paymentStatus = invoice.payment?.status;
      if (invoice.preapproval_id && (paymentStatus === 'rejected' || paymentStatus === 'approved')) {
        await createAdminClient()
          .from('subscription')
          .update({ payment_failed_at: paymentStatus === 'rejected' ? new Date().toISOString() : null })
          .eq('mp_preapproval_id', invoice.preapproval_id);
      }
      return NextResponse.json({ received: true });
    }

    // Fetch the latest state from MP
    const preApproval = new PreApproval(mp);
    const subscription = await preApproval.get({ id: preapprovalId }) as PreApprovalResponse & {
      preapproval_plan_id?: string;
      external_reference?: string;
    };

    const mpStatus = subscription.status as string;
    const mpPlanId = subscription.preapproval_plan_id as string | undefined;
    const externalRef = subscription.external_reference as string | undefined;

    // For subscriptions without plan: plan is encoded in external_reference as "userId|planId"
    const planPart = externalRef?.split('|')[1];
    const parsedPlan: PlanId | undefined =
      planPart && ['advance', 'pro'].includes(planPart) ? (planPart as PlanId) : undefined;
    const planFromMpPlanId = Object.entries(PLAN_CONFIG).find(
      ([, cfg]) => process.env[cfg.mpPlanIdEnvVar] === mpPlanId
    )?.[0] as PlanId | undefined;
    const plan: PlanId = parsedPlan /* c8 ignore next */ ?? planFromMpPlanId ?? 'advance';

    // Map MP status to our status
    const mappedStatus = statusMap[mpStatus] ?? 'pending';

    const admin = createAdminClient();

    // Find the existing subscription record by mp_preapproval_id
    const { data: existing } = await admin
      .from('subscription')
      .select('id, organization_id, plan, status')
      .eq('mp_preapproval_id', preapprovalId)
      .maybeSingle();

    if (existing) {
      // Update status and payer_email (MP is the source of truth for the payer's email)
      const payerEmail = (subscription.payer_email as string) ?? '';
      await admin
        .from('subscription')
        .update({
          status: mappedStatus,
          ...(payerEmail ? { payer_email: payerEmail } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id);

      // Activate only on the transition to authorized: monthly payment events also
      // arrive as 'authorized', and replaying one for an older preapproval would
      // restore its plan and cancel the newer one.
      if (mappedStatus === 'authorized' && existing.status !== 'authorized') {
        await activateSubscription(admin, {
          organizationId: existing.organization_id,
          plan: existing.plan,
          preapprovalId,
          externalReference: externalRef,
          amount: subscription.auto_recurring?.transaction_amount,
        });
      }

      // MP pausa la preapproval cuando no puede cobrar: es el "bloqueo por deuda".
      // No bloqueamos nada en la plataforma, solo avisamos a los socios.
      if (mappedStatus === 'paused' && existing.status !== 'paused') {
        const { data: org } = await admin
          .from('organization')
          .select('name')
          .eq('id', existing.organization_id)
          .maybeSingle();
        const name = org?.name ?? `#${existing.organization_id}`;
        await sendPlatformAlert(
          `Pago rechazado: ${name}`,
          'Suscripción pausada por deuda',
          'Mercado Pago no pudo cobrar y pausó la suscripción. El club sigue en su plan.',
          dataTable([
            { label: 'Club', value: esc(name) },
            { label: 'Plan', value: esc(existing.plan) },
            { label: 'Pagador', value: esc(payerEmail || '—') },
          ])
        );
      }

      // Revert to trial only if nothing else is paying: this event also fires for
      // the old plan we cancel after a switch and for abandoned checkouts.
      if (mappedStatus === 'cancelled') {
        const { count } = await admin
          .from('subscription')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', existing.organization_id)
          .eq('status', 'authorized');

        if (!count) {
          await changeOrgPlan(admin, existing.organization_id, 'trial');
        }
      }
    } else {
      // Subscription not in our DB yet (edge case: webhook arrived before onboarding step 5)
      // plan already resolved above (from external_reference or mpPlanId)

      // We need the organization; use external_reference = auth user id (before |) or full string
      const authUserId = externalRef?.includes('|')
        ? externalRef.split('|')[0]
        : (subscription.external_reference as string | undefined);
      if (authUserId) {
        const { data: appUser } = await admin
          .from('app_user')
          .select('organization_id')
          .eq('auth_user_id', authUserId)
          .maybeSingle();

        if (appUser?.organization_id) {
          const config = PLAN_CONFIG[plan];
          await admin.from('subscription').upsert(
            {
              organization_id: Number(appUser.organization_id),
              mp_preapproval_id: preapprovalId,
              mp_plan_id: mpPlanId ?? plan, // MP plan ID or our plan when subscription has no plan
              plan,
              status: mappedStatus,
              payer_email: (subscription.payer_email as string) ?? '',
              // MP sabe si salió con o sin promo; el precio de PLAN_CONFIG es sólo el de promo.
              amount: subscription.auto_recurring?.transaction_amount ?? config.amount,
              currency: config.currency,
            },
            { onConflict: 'mp_preapproval_id' }
          );

          if (mappedStatus === 'authorized') {
            await activateSubscription(admin, {
              organizationId: Number(appUser.organization_id),
              plan,
              preapprovalId,
              externalReference: externalRef,
              amount: subscription.auto_recurring?.transaction_amount,
            });
          }
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error('[mp-webhook]', err);
    // Always return 200 to avoid MP retrying indefinitely on our errors
    return NextResponse.json({ received: true });
  }
}
