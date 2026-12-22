import { ChevronRight, CreditCard, History, Mail, MessageCircle, Phone, ShieldBan, Store } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';

import { getOwnerProfile } from '@/actions/dashboard/organization/owner-profile';
import HiddenToggle from '@/components/dashboard/organization/hidden-toggle';
import { OwnerProfileDialog } from '@/components/dashboard/organization/owner-profile-dialog';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getCurrentUser } from '@/lib/auth/get-current-user';
import { isAdmin } from '@/lib/auth/roles';
import { INDUSTRIES } from '@/lib/industries';
import type { OwnerProfile } from '@/types/owner-profile';

/** wa.me pide el número internacional sin signos; un celular argentino cargado a 10 dígitos lleva 549 adelante. */
function whatsappNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '').replace(/^0/, '');
  return digits.length === 10 ? `549${digits}` : digits;
}

export default async function OwnerProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, getCurrentUser()]);
  const orgId = Number(id);
  if (!isAdmin(user) || !Number.isInteger(orgId)) notFound();

  const profile = await getOwnerProfile(orgId);
  if (!profile) notFound();

  const [t, tIndustry, tPlan, tOpp, format, locale] = await Promise.all([
    getTranslations('Dashboard.ownerProfile'),
    getTranslations('Dashboard.clubProfile.industries'),
    getTranslations('Dashboard.opportunities.plans'),
    getTranslations('Dashboard.opportunities'),
    getFormatter(),
    getLocale(),
  ]);

  const { organization: org, address, crm, usage, history } = profile;
  const industry = org.industry && (INDUSTRIES as readonly string[]).includes(org.industry) ? tIndustry(org.industry) : org.industry;
  const { ownerName, email, phone, addressText, billing } = contactInfo(profile);
  const day = (v: string) => new Date(v).toLocaleDateString(locale, { timeZone: 'America/Argentina/Buenos_Aires' });

  const stats = [
    { label: t('usage.beneficiaries'), value: usage.beneficiaries },
    { label: t('usage.operations'), value: usage.operations },
    { label: t('usage.rewards'), value: usage.rewards },
    { label: t('usage.redemptions'), value: usage.redemptions },
    { label: t('usage.branches'), value: usage.branches },
    { label: t('usage.cashiers'), value: usage.cashiers },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <HeaderCard industry={industry} org={org} state={address?.state ?? null} t={t} tPlan={tPlan} />

      <Card>
        <CardHeader>
          <CardTitle>{t('contact.title')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t('contact.owner')}</span>
            <span>{ownerName || '—'}</span>
          </div>
          <p className="flex items-center gap-2"><Mail className="size-4 text-muted-foreground" />{email ?? '—'}</p>
          <p className="flex items-center gap-2"><Phone className="size-4 text-muted-foreground" />{phone ?? '—'}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('usage.title')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {stats.map((s) => (
              <div key={s.label} className="rounded-lg bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="text-lg font-semibold">{format.number(s.value)}</p>
              </div>
            ))}
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">{t('usage.lastOperation')}</span>
            <span suppressHydrationWarning>
              {usage.lastOperation ? format.relativeTime(new Date(usage.lastOperation), new Date()) : t('usage.never')}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('internal.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Field label={t('fields.account_manager')}>{crm.account_manager ?? '—'}</Field>
            <Field label={t('fields.billing')}>{billing || '—'}</Field>
            <div className="sm:col-span-2">
              <Field label={t('fields.address')}>{addressText || '—'}</Field>
            </div>
            <div className="sm:col-span-2">
              <Field label={t('fields.internal_notes')}>
                <span className="whitespace-pre-line">{crm.internal_notes ?? '—'}</span>
              </Field>
            </div>
          </dl>
        </CardContent>
      </Card>

      <ActionsCard email={email} phone={phone} profile={profile} t={t} />

      <HistoryCard day={day} history={history} org={org} t={t} tOpp={tOpp} tPlan={tPlan} />
    </div>
  );
}

/** Contacto con respaldo: si la org no cargó el suyo, el email del owner y el teléfono de una sucursal. */
function contactInfo({ organization: org, owner, address, branchPhone }: OwnerProfile) {
  return {
    ownerName: [owner?.first_name, owner?.last_name].filter(Boolean).join(' '),
    email: org.contact_email ?? owner?.email ?? null,
    phone: org.contact_phone ?? branchPhone,
    addressText: address
      ? [[address.street, address.number].filter(Boolean).join(' '), address.city, address.state, address.zip_code].filter(Boolean).join(', ')
      : '',
    billing: [org.business_name, org.tax_id].filter(Boolean).join(' · '),
  };
}

type Translate = Awaited<ReturnType<typeof getTranslations>>;

function HistoryCard({ org, history, day, t, tPlan, tOpp }: {
  org: OwnerProfile['organization'];
  history: OwnerProfile['history'];
  day: (v: string) => string;
  t: Translate;
  tPlan: Translate;
  tOpp: Translate;
}) {
  return (
    <Card id="historial">
      <CardHeader>
        <CardTitle>{t('history.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {org.plan_changed_at && org.previous_plan && (
          <p suppressHydrationWarning>
            {t('history.planChange', { date: day(org.plan_changed_at), from: tPlan(org.previous_plan), to: tPlan(org.plan) })}
          </p>
        )}
        <p suppressHydrationWarning>{t('history.created', { date: day(`${org.creation_date}T12:00:00Z`) })}</p>
        {history.length === 0 ? (
          <p className="text-muted-foreground">{t('history.empty')}</p>
        ) : (
          <ul className="divide-y">
            {history.map((h) => (
              <li key={h.id} className="py-2">
                <p className="font-medium" suppressHydrationWarning>
                  {day(h.detected_at)} · {tOpp(`categories.${h.category}.title`)} · {tOpp(`statuses.${h.status}.label`)}
                </p>
                {(h.assigned_to || h.last_contact_at) && (
                  <p className="text-muted-foreground">
                    {[h.assigned_to, h.last_contact_at && t('history.lastContact', { date: day(`${h.last_contact_at}T12:00:00Z`) })].filter(Boolean).join(' · ')}
                  </p>
                )}
                {h.notes && <p className="whitespace-pre-line text-muted-foreground">{h.notes}</p>}
              </li>
            ))}
          </ul>
        )}
        <Link className="inline-block text-primary hover:underline" href={`/dashboard/messages?org=${org.id}`}>
          {t('history.messages')}
        </Link>
      </CardContent>
    </Card>
  );
}

function HeaderCard({ org, industry, state, t, tPlan }: {
  org: OwnerProfile['organization'];
  industry: string | null;
  state: string | null;
  t: Translate;
  tPlan: Translate;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 pt-6">
        {org.logo_url ? (
          <Image alt={org.name} className="size-14 rounded-lg object-contain" height={56} src={org.logo_url} width={56} />
        ) : (
          <div className="flex size-14 items-center justify-center rounded-lg bg-muted">
            <Store className="size-7 text-muted-foreground" />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold">{org.name}</h1>
          <p className="text-sm text-muted-foreground">{[industry, state].filter(Boolean).join(' · ') || '—'}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge variant={org.published_at ? 'default' : 'secondary'}>
              {org.published_at ? t('published') : t('unpublished')}
            </Badge>
            <Badge variant="outline">{tPlan(org.plan)}</Badge>
            {org.hidden_by_admin && <Badge variant="destructive">{t('blocked')}</Badge>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

const actionRow = 'flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-sm hover:bg-muted';
const disabledRow = 'flex w-full items-center gap-3 px-2 py-2.5 text-sm text-muted-foreground';

function ActionsCard({ profile, email, phone, t }: { profile: OwnerProfile; email: string | null; phone: string | null; t: Translate }) {
  const org = profile.organization;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('actions.title')}</CardTitle>
      </CardHeader>
      <CardContent className="divide-y">
        {phone ? (
          <a className={actionRow} href={`https://wa.me/${whatsappNumber(phone)}`} rel="noopener noreferrer" target="_blank">
            <MessageCircle className="size-4" /> <span className="flex-1">{t('actions.whatsapp')}</span> <ChevronRight className="size-4" />
          </a>
        ) : (
          <p className={disabledRow}><MessageCircle className="size-4" /> {t('actions.whatsappMissing')}</p>
        )}
        {email ? (
          <a className={actionRow} href={`mailto:${email}`}>
            <Mail className="size-4" /> <span className="flex-1">{t('actions.email')}</span> <ChevronRight className="size-4" />
          </a>
        ) : (
          <p className={disabledRow}><Mail className="size-4" /> {t('actions.emailMissing')}</p>
        )}
        <OwnerProfileDialog className={actionRow} profile={profile} />
        <Link className={actionRow} href="/dashboard/organization_plan_limits">
          <CreditCard className="size-4" /> <span className="flex-1">{t('actions.plan')}</span> <ChevronRight className="size-4" />
        </Link>
        <a className={actionRow} href="#historial">
          <History className="size-4" /> <span className="flex-1">{t('actions.history')}</span> <ChevronRight className="size-4" />
        </a>
        <div className={actionRow}>
          <ShieldBan className="size-4" />
          <span className="flex-1">{org.hidden_by_admin ? t('actions.unblock') : t('actions.block')}</span>
          <HiddenToggle hidden={org.hidden_by_admin} organizationId={String(org.id)} />
        </div>
      </CardContent>
    </Card>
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
