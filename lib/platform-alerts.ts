import * as Sentry from '@sentry/nextjs';
import { brandedEmailLayout, dataTable, esc, sectionHeading, subtitle } from '@/lib/email-template';
import { NEW_CLUB_RECIPIENTS } from '@/lib/notify-new-club';
import { PLAN_ORDER } from '@/lib/plans/config';
import type { createAdminClient } from '@/lib/supabase/admin';
import type { PlanType } from '@/types/plan';

type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * Alerta comercial interna a los socios (ticket "alertas"). Nunca tira: si
 * Resend falla, el cambio de plan o el webhook siguen y queda en Sentry.
 */
export async function sendPlatformAlert(subject: string, heading: string, intro: string, body: string): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn(`\n📧  [DEV] Alerta (no RESEND_API_KEY set): ${subject}\n`);
    return;
  }
  // Import diferido: lib/resend tira al cargar sin key.
  const { resend, EMAIL_FROM } = await import('@/lib/resend');
  try {
    const { error } = await resend.emails.send({
      from: EMAIL_FROM,
      to: NEW_CLUB_RECIPIENTS,
      subject,
      html: brandedEmailLayout(`${sectionHeading(esc(heading))}${subtitle(esc(intro))}${body}`),
    });
    if (error) throw error;
  } catch (err) {
    console.error('[platform-alert] Resend error:', err);
    Sentry.captureException(err, {
      tags: { area: 'platform.alert' },
      extra: { subject },
    });
  }
}

/**
 * Único lugar donde cambia organization.plan. Compara y cambia en un solo
 * UPDATE (`.eq('plan', anterior)`): el webhook y verify-subscription llegan
 * juntos para el mismo pago y solo el que gana manda la alerta.
 */
export async function changeOrgPlan(admin: AdminClient, organizationId: number, plan: string): Promise<void> {
  const { data: org } = await admin.from('organization').select('name, plan').eq('id', organizationId).maybeSingle();

  if (!org) {
    await admin.from('organization').update({ plan }).eq('id', organizationId);
    return;
  }
  if (org.plan === plan) return;

  const { data: changed } = await admin
    .from('organization')
    .update({ plan })
    .eq('id', organizationId)
    .eq('plan', org.plan)
    .select('id');
  // Perdió la carrera contra otro request: se escribe igual, como antes de las
  // alertas (gana la última activación), pero sin mandar un segundo mail.
  if (!changed?.length) {
    await admin.from('organization').update({ plan }).eq('id', organizationId);
    return;
  }

  const from = PLAN_ORDER.indexOf(org.plan as PlanType);
  const to = PLAN_ORDER.indexOf(plan as PlanType);
  const [subject, heading] =
    plan === 'trial'
      ? [`Baja de suscripción: ${org.name}`, 'Un club canceló su suscripción']
      : org.plan === 'trial'
        ? [`Nueva suscripción paga: ${org.name}`, 'Nueva suscripción paga']
        : to < from
          ? [`Downgrade de plan: ${org.name}`, 'Un club bajó de plan']
          : [`Upgrade de plan: ${org.name}`, 'Un club subió de plan'];

  await sendPlatformAlert(
    subject,
    heading,
    'Cambio de plan registrado en Puntos Club.',
    dataTable([
      { label: 'Club', value: esc(org.name ?? `#${organizationId}`) },
      { label: 'Plan anterior', value: esc(org.plan ?? '—') },
      { label: 'Plan nuevo', value: esc(plan) },
    ])
  );
}
