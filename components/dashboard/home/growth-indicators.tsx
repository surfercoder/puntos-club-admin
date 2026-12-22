import Link from "next/link";
import { getTranslations } from "next-intl/server";

import type { GrowthMetrics } from "@/actions/dashboard/analytics/actions";
import { GROWTH_PERIODS, cn, type GrowthPeriod } from "@/lib/utils";

const NUMBER_FORMATTER = new Intl.NumberFormat("es-AR");
const CURRENCY_FORMATTER = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

const INDICATORS = [
  "beneficiaries_total",
  "beneficiaries_new",
  "beneficiaries_active",
  "purchases",
  "redemptions",
  "mrr",
  "subscriptions_new",
  "subscriptions_cancelled",
] as const;

/**
 * Sin JS de cliente: los presets son links y el rango personalizado es un form GET.
 * `range` viaja en los dos para no pisar el selector de meses del resto del dashboard.
 */
export async function GrowthIndicators({
  data,
  period,
  range,
}: {
  data: GrowthMetrics;
  period: GrowthPeriod;
  range: number;
}) {
  const t = await getTranslations("Dashboard.home.growth");

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <h2 className="text-base font-semibold">{t("title")}</h2>
        <nav aria-label={t("periodLabel")} className="flex flex-wrap gap-2">
          {GROWTH_PERIODS.filter((p) => p !== "custom").map((p) => (
            <Link
              key={p}
              href={`?range=${range}&growth=${p}`}
              scroll={false}
              aria-current={period.period === p ? "true" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 text-sm",
                period.period === p
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-muted",
              )}
            >
              {t(`periods.${p}`)}
            </Link>
          ))}
        </nav>
      </div>

      <form
        method="get"
        className={cn(
          "mt-3 flex flex-wrap items-end gap-2 text-sm",
          period.period === "custom" && "rounded-lg bg-muted/50 p-2",
        )}
      >
        <input type="hidden" name="range" value={range} />
        <input type="hidden" name="growth" value="custom" />
        <span className="self-center font-medium">{t("periods.custom")}</span>
        <label className="flex items-center gap-1">
          {t("from")}
          <input
            type="date"
            name="from"
            required
            defaultValue={period.from}
            className="rounded-md border bg-background px-2 py-1"
          />
        </label>
        <label className="flex items-center gap-1">
          {t("to")}
          <input
            type="date"
            name="to"
            required
            defaultValue={period.to}
            className="rounded-md border bg-background px-2 py-1"
          />
        </label>
        <button type="submit" className="rounded-md border px-3 py-1 hover:bg-muted">
          {t("apply")}
        </button>
      </form>

      <dl className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        {INDICATORS.map((key) => (
          <div key={key} className="flex flex-col gap-1 rounded-xl bg-muted/50 p-4">
            <dt className="text-sm font-semibold">{t(`${key}.label`)}</dt>
            <dd className="text-2xl font-bold tabular-nums">
              {(key === "mrr" ? CURRENCY_FORMATTER : NUMBER_FORMATTER).format(data[key])}
            </dd>
            <dd className="text-xs text-muted-foreground">{t(`${key}.hint`)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
