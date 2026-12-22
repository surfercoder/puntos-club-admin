import { getTranslations } from "next-intl/server";

import type { ClubStatus as ClubStatusData } from "@/actions/dashboard/analytics/actions";
import { CLUB_ACTIVITY_DAYS } from "@/lib/utils";

const NUMBER_FORMATTER = new Intl.NumberFormat("es-AR");

const INDICATORS = [
  "owners",
  "published",
  "unpublished",
  "active",
  "inactive",
  "blocked",
  "churned",
  "newOwners",
] as const;

export async function ClubStatus({ data, owners }: { data: ClubStatusData; owners: number }) {
  const t = await getTranslations("Dashboard.home.clubStatus");
  const values = { ...data, owners };

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <h2 className="text-base font-semibold">{t("title")}</h2>
      <dl className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        {INDICATORS.map((key) => (
          <div key={key} className="flex flex-col gap-1 rounded-xl bg-muted/50 p-4">
            <dt className="text-sm font-semibold">{t(`${key}.label`)}</dt>
            <dd className="text-2xl font-bold tabular-nums">{NUMBER_FORMATTER.format(values[key])}</dd>
            <dd className="text-xs text-muted-foreground">
              {t(`${key}.hint`, { days: CLUB_ACTIVITY_DAYS })}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
