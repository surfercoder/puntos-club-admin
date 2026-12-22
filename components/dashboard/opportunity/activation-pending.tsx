import { CircleCheck, CircleX, MessageCircle, Store } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { createClient } from '@/lib/supabase/server';

/** Mismas claves que private.org_activation_steps. */
const ACTIVATION_STEPS = ['rewards', 'mother_rule', 'branch', 'cashier'] as const;
type Step = (typeof ACTIVATION_STEPS)[number];

type PendingOrg = {
  organization_id: number;
  name: string;
  plan: string;
  logo_url: string | null;
  creation_date: string;
  steps: Record<Step, boolean>;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Días desde el alta. creation_date es `date`: se compara en UTC, sin zona horaria. Server component: no hidrata. */
function daysSince(date: string) {
  return Math.max(0, Math.floor((Date.now() - Date.parse(date)) / DAY_MS));
}

/** Panel "Owners pendientes de activación": clubes con algún paso de arranque sin hacer. */
export async function ActivationPending() {
  const [t, supabase] = await Promise.all([getTranslations('Dashboard.opportunities'), createClient()]);
  const { data, error } = await supabase.rpc('activation_pending');
  if (error) console.error('[activation_pending]', error);
  const orgs = (data ?? []) as PendingOrg[];
  if (!orgs.length) return null;

  return (
    <section className="rounded-xl border p-5">
      <h2 className="font-semibold">{t('activationPending.title')}</h2>
      <div className="mt-4 space-y-4">
        {orgs.map((o) => {
          const pending = ACTIVATION_STEPS.filter((s) => !o.steps[s]);
          const progress = Math.round(((ACTIVATION_STEPS.length - pending.length) / ACTIVATION_STEPS.length) * 100);
          const days = daysSince(o.creation_date);
          // Con un solo pendiente alcanza con nombrarlo; con más, el checklist entero.
          const shown = pending.length > 1 ? ACTIVATION_STEPS : pending;

          return (
            <article key={o.organization_id} className="rounded-xl border bg-card p-4 shadow-sm">
              <header className="flex items-start gap-3">
                {o.logo_url ? (
                  <img alt="" className="size-10 rounded-lg object-cover" src={o.logo_url} />
                ) : (
                  <span className="grid size-10 place-items-center rounded-lg bg-muted">
                    <Store className="size-5 text-muted-foreground" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">{o.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {t(`plans.${o.plan}`)} · {t('activationPending.registered', { days })}
                  </p>
                </div>
                <span className="text-sm text-muted-foreground">{progress}%</span>
              </header>

              <div
                aria-label={t('activationPending.progress')}
                aria-valuemax={100}
                aria-valuemin={0}
                aria-valuenow={progress}
                className="mt-3 h-1.5 rounded-full bg-muted"
                role="progressbar"
              >
                <div className="h-full rounded-full bg-emerald-500/60" style={{ width: `${progress}%` }} />
              </div>

              <ul className="mt-3 space-y-2 text-sm">
                {shown.map((s) => (
                  <li key={s} className="flex items-center gap-2">
                    {o.steps[s] ? (
                      <CircleCheck className="size-4 fill-green-700 text-white" />
                    ) : (
                      <CircleX className="size-4 text-red-500" />
                    )}
                    {t(`activationPending.steps.${s}.${o.steps[s] ? 'done' : 'pending'}`)}
                  </li>
                ))}
              </ul>
              {pending.length === 1 && <p className="mt-2 text-sm text-muted-foreground">{t('activationPending.restDone')}</p>}

              <footer className="mt-4 flex flex-wrap justify-between gap-3 border-t pt-3 text-sm font-medium">
                <Link className="inline-flex items-center gap-1.5 hover:underline" href={`/dashboard/messages?org=${o.organization_id}`}>
                  <MessageCircle className="size-4 text-green-700" /> {t('activationPending.contact')}
                </Link>
                <Link className="inline-flex items-center gap-1.5 hover:underline" href={`/dashboard/organization/${o.organization_id}`}>
                  <Store className="size-4" /> {t('activationPending.enter')}
                </Link>
              </footer>
            </article>
          );
        })}
      </div>
    </section>
  );
}
