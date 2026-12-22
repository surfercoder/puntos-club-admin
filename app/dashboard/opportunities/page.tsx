import { Radar } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { CATEGORY_STYLE, STATUS_DOT } from '@/components/dashboard/opportunity/opportunity-meta';
import { getCurrentUser } from '@/lib/auth/get-current-user';
import { isAdmin } from '@/lib/auth/roles';
import { cn } from '@/lib/utils';
import { OPPORTUNITY_CATEGORIES, OPPORTUNITY_STATUSES } from '@/schemas/opportunity.schema';

export default async function OpportunitiesPage() {
  const [t, user] = await Promise.all([getTranslations('Dashboard.opportunities'), getCurrentUser()]);
  // El proxy deja pasar a owners y collaborators: este page es solo del superadmin.
  if (!isAdmin(user)) notFound();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Radar className="size-7 text-primary" />
        <div>
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
          <p className="text-muted-foreground">{t('description')}</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {OPPORTUNITY_CATEGORIES.map((category) => {
          const style = CATEGORY_STYLE[category];
          return (
            <Link
              key={category}
              className={cn('rounded-xl p-5 transition-shadow hover:shadow-md', style.card)}
              href={`/dashboard/opportunities/${style.slug}`}
            >
              <style.icon className={cn('size-6', style.icon_)} />
              <h2 className="mt-3 font-semibold">{t(`categories.${category}.title`)}</h2>
              <p className="mt-1 text-sm">{t(`categories.${category}.description`)}</p>
            </Link>
          );
        })}
      </div>

      <section className="rounded-xl border p-5">
        <h2 className="font-semibold">{t('statusesTitle')}</h2>
        <ul className="mt-2 divide-y">
          {OPPORTUNITY_STATUSES.map((status) => (
            <li key={status} className="flex items-center justify-between gap-4 py-3">
              <span className="flex items-center gap-2 font-medium">
                <span className={cn('size-2.5 rounded-full', STATUS_DOT[status])} />
                {t(`statuses.${status}.label`)}
              </span>
              <span className="text-sm text-muted-foreground">{t(`statuses.${status}.hint`)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
