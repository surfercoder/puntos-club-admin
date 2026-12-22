import { MessagesSquare } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { STATUS_DOT } from '@/components/dashboard/opportunity/opportunity-meta';
import { OpportunityForm } from '@/components/dashboard/opportunity/opportunity-form';
import { cn } from '@/lib/utils';
import type { Opportunity, OpportunityOwner } from '@/types/opportunity';

const AR_TZ = 'America/Argentina/Buenos_Aires';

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

  const features = (o.detail.features ?? [])
    .map((f) => `${t(`features.${f.feature}`)} ${f.usage}/${f.limit}`)
    .join(', ');
  const when = o.detail.last_sale ?? o.detail.ends_at;
  const reason = t(`reasons.${o.reason}`, { features, sales: o.detail.sales ?? 0, date: when ? stamp(when) : '' });
  const org = o.organization;
  const phones = [...new Set([org?.contact_phone, ...(org?.branch ?? []).map((b) => b.phone)].filter(Boolean))] as string[];
  const ownerNames = owners.map((w) => [w.first_name, w.last_name].filter(Boolean).join(' ')).filter(Boolean);
  const emails = [...new Set([...owners.map((w) => w.email), org?.contact_email].filter(Boolean))] as string[];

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

      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t('fields.detectedAt')}>{stamp(o.detected_at)}</Field>
        <Field label={t('fields.plan')}>{org ? t(`plans.${org.plan}`) : '—'}</Field>
        <Field label={t('fields.contact')}>
          {emails.map((e) => (
            <a key={e} className="block underline-offset-2 hover:underline" href={`mailto:${e}`}>{e}</a>
          ))}
          {phones.map((p) => (
            <a key={p} className="block underline-offset-2 hover:underline" href={`tel:${p}`}>{p}</a>
          ))}
          {emails.length + phones.length === 0 ? '—' : null}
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
