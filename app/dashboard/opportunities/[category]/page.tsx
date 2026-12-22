import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';

import { detectOpportunities } from '@/actions/dashboard/opportunity/actions';
import { ActivationPending } from '@/components/dashboard/opportunity/activation-pending';
import { CATEGORY_STYLE } from '@/components/dashboard/opportunity/opportunity-meta';
import { OpportunityCard } from '@/components/dashboard/opportunity/opportunity-card';
import { getCurrentUser } from '@/lib/auth/get-current-user';
import { isAdmin } from '@/lib/auth/roles';
import { createClient } from '@/lib/supabase/server';
import { cn } from '@/lib/utils';
import { OPPORTUNITY_CATEGORIES, OPPORTUNITY_STATUSES } from '@/schemas/opportunity.schema';
import type { Opportunity, OpportunityOwner } from '@/types/opportunity';

const OPEN_STATUSES = ['new', 'contacted', 'following'];
const FILTERS = ['open', ...OPPORTUNITY_STATUSES, 'all'] as const;

export default async function OpportunityCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const [t, locale, user, { category: slug }, { status }] = await Promise.all([
    getTranslations('Dashboard.opportunities'),
    getLocale(),
    getCurrentUser(),
    params,
    searchParams,
  ]);
  const category = OPPORTUNITY_CATEGORIES.find((c) => CATEGORY_STYLE[c].slug === slug);
  if (!isAdmin(user) || !category) notFound();
  const filter = FILTERS.find((f) => f === status) ?? 'open';

  await detectOpportunities();

  const supabase = await createClient();
  let query = supabase
    .from('opportunity')
    .select('*, organization:organization(name, plan, contact_email, contact_phone, branch(phone))')
    .eq('category', category)
    .order('detected_at', { ascending: false });
  if (filter === 'open') query = query.in('status', OPEN_STATUSES);
  else if (filter !== 'all') query = query.eq('status', filter);
  const { data } = await query;
  const opportunities = (data ?? []) as Opportunity[];

  const { data: owners } = opportunities.length
    ? await supabase
        .from('app_user')
        .select('organization_id, first_name, last_name, email, role:user_role!inner(name)')
        .eq('role.name', 'owner')
        .in('organization_id', [...new Set(opportunities.map((o) => o.organization_id))])
    : { data: [] };
  const ownersByOrg = Map.groupBy((owners ?? []) as OpportunityOwner[], (o) => o.organization_id);

  const style = CATEGORY_STYLE[category];

  return (
    <div className="space-y-6">
      <Link className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" href="/dashboard/opportunities">
        <ArrowLeft className="size-4" /> {t('back')}
      </Link>
      <div className="flex items-center gap-3">
        <span className={cn('rounded-lg p-2', style.card)}>
          <style.icon className={cn('size-6', style.icon_)} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">{t(`categories.${category}.title`)}</h1>
          <p className="text-muted-foreground">{t(`categories.${category}.description`)}</p>
        </div>
      </div>

      {category === 'activation' && <ActivationPending />}

      <nav aria-label={t('filterLabel')} className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f}
            aria-current={f === filter ? 'page' : undefined}
            className={cn(
              'rounded-full border px-3 py-1 text-sm',
              f === filter ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
            )}
            href={`/dashboard/opportunities/${slug}?status=${f}`}
          >
            {t(`filters.${f}`)}
          </Link>
        ))}
      </nav>

      {opportunities.length ? (
        <div className="space-y-4">
          {opportunities.map((o) => (
            <OpportunityCard key={o.id} locale={locale} opportunity={o} owners={ownersByOrg.get(o.organization_id) ?? []} />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border p-8 text-center text-muted-foreground">{t('empty')}</p>
      )}
    </div>
  );
}
