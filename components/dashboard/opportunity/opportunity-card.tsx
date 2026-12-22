import { MessagesSquare, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { STATUS_DOT } from '@/components/dashboard/opportunity/opportunity-meta';
import { OpportunityForm } from '@/components/dashboard/opportunity/opportunity-form';
import { cn } from '@/lib/utils';
import type { Opportunity, OpportunityOwner } from '@/types/opportunity';

const AR_TZ = 'America/Argentina/Buenos_Aires';
/** Alertas de Crecimiento que ya tocaron el tope (el resto está "próximo"). */
const AT_LIMIT = new Set(['notifications_exhausted', 'beneficiaries_max']);

export async function OpportunityCard({
  opportunity: o,
  owners,
  locale,
}: {
  opportunity: Opportunity;
  owners: OpportunityOwner[];
  locale: string;
}) {
  const t = await getTranslations('Dashboard.opportunities');
  // timestamptz en hora de Argentina; las columnas `date` vienen sin hora y se leen en UTC.
  const stamp = (v: string) => new Date(v).toLocaleDateString(locale, { timeZone: AR_TZ });
  const day = (v: string | null) => (v ? new Date(v).toLocaleDateString(locale, { timeZone: 'UTC' }) : '—');

  const reason = t(`reasons.${o.reason}`, reasonParams(o.detail, t, stamp));
  const org = o.organization;
  const ownerNames = owners.map((w) => [w.first_name, w.last_name].filter(Boolean).join(' ')).filter(Boolean);

  return (
    <article className="rounded-xl border bg-card p-5 shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{org?.name ?? `#${o.organization_id}`}</h2>
          <p className="text-sm text-muted-foreground">{ownerNames.join(', ') || t('noOwner')}</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm">
          <span className={cn('size-2.5 rounded-full', STATUS_DOT[o.status])} />
          {t(`statuses.${o.status}.label`)}
        </span>
      </header>

      <p className="mt-3 font-medium">{reason}</p>

      {o.category === 'growth' && o.detail.next_plan !== undefined && (
        <GrowthDetail opportunity={o} locale={locale} t={t} />
      )}

      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t('fields.detectedAt')}>{stamp(o.detected_at)}</Field>
        <Field label={t('fields.plan')}>{org ? t(`plans.${org.plan}`) : '—'}</Field>
        <Field label={t('fields.contact')}>
          <Contacts org={org} owners={owners} />
        </Field>
        <Field label={t('fields.assignedTo')}>{o.assigned_to ?? '—'}</Field>
        <Field label={t('fields.lastContactAt')}>{day(o.last_contact_at)}</Field>
        <Field label={t('fields.nextFollowUpAt')}>{day(o.next_follow_up_at)}</Field>
        <div className="sm:col-span-2 lg:col-span-3">
          <Field label={t('fields.notes')}>
            <span className="whitespace-pre-line">{o.notes ?? '—'}</span>
          </Field>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap items-start gap-3 border-t pt-4">
        <details className="group min-w-0 flex-1">
          <summary className="cursor-pointer text-sm font-medium text-primary">{t('manage')}</summary>
          <OpportunityForm opportunity={o} />
        </details>
        <Link
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          href={`/dashboard/messages?org=${o.organization_id}`}
        >
          <MessagesSquare className="size-4" /> {t('message')}
        </Link>
      </div>
    </article>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
    </div>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<'Dashboard.opportunities'>>>;

function GrowthDetail({ opportunity: o, locale, t }: { opportunity: Opportunity; locale: string; t: T }) {
  return (
    <section className="mt-4 space-y-3 rounded-lg border p-4">
      <span
        className={cn(
          'inline-block rounded-full px-2.5 py-0.5 text-xs font-medium',
          AT_LIMIT.has(o.reason) ? 'bg-rose-100 text-rose-800' : 'bg-orange-100 text-orange-800',
        )}
      >
        {t(AT_LIMIT.has(o.reason) ? 'growth.atLimit' : 'growth.nearLimit')}
      </span>
      {(o.detail.features ?? []).map((f) => (
        <div key={f.feature}>
          <div className="flex justify-between text-sm">
            <span>{t(`features.${f.feature}`)}</span>
            <span className="font-semibold tabular-nums">
              {f.usage.toLocaleString(locale)} / {f.limit.toLocaleString(locale)}
            </span>
          </div>
          <div
            aria-label={t(`features.${f.feature}`)}
            aria-valuemax={f.limit}
            aria-valuemin={0}
            aria-valuenow={f.usage}
            className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
          >
            <div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.min(100, (f.usage / f.limit) * 100)}%` }} />
          </div>
        </div>
      ))}
      <div className="flex gap-2 border-t pt-3">
        <TrendingUp className="mt-0.5 size-4 shrink-0 text-green-700" />
        <div>
          <p className="font-medium">{t('growth.detected')}</p>
          <p className="text-sm text-muted-foreground">
            {o.detail.next_plan ? t('growth.upgrade', { plan: t(`plans.${o.detail.next_plan}`) }) : t('growth.topPlan')}
          </p>
        </div>
      </div>
    </section>
  );
}

function reasonParams(d: Opportunity['detail'], t: T, stamp: (v: string) => string) {
  const features = (d.features ?? []).map((f) => `${t(`features.${f.feature}`)} ${f.usage}/${f.limit}`).join(', ');
  const when = d.last_operation ?? d.last_login ?? d.last_sale ?? d.ends_at;
  return {
    features,
    sales: d.sales ?? 0,
    date: when ? stamp(when) : '',
    count: d.beneficiaries ?? 0,
    current: d.current ?? 0,
    previous: d.previous ?? 0,
  };
}

function Contacts({ org, owners }: { org: Opportunity['organization']; owners: OpportunityOwner[] }) {
  const phones = [...new Set([org?.contact_phone, ...(org?.branch ?? []).map((b) => b.phone)].filter(Boolean))] as string[];
  const emails = [...new Set([...owners.map((w) => w.email), org?.contact_email].filter(Boolean))] as string[];
  if (emails.length + phones.length === 0) return '—';
  return (
    <>
      {emails.map((e) => (
        <a key={e} className="block underline-offset-2 hover:underline" href={`mailto:${e}`}>{e}</a>
      ))}
      {phones.map((p) => (
        <a key={p} className="block underline-offset-2 hover:underline" href={`tel:${p}`}>{p}</a>
      ))}
    </>
  );
}
