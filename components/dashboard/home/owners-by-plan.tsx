import { getTranslations } from "next-intl/server";

import type { OwnersByPlan as OwnersByPlanData } from "@/actions/dashboard/analytics/actions";
import { PLAN_ORDER } from "@/lib/plans/config";
import type { PlanType } from "@/types/plan";

const NUMBER_FORMATTER = new Intl.NumberFormat("es-AR");
const PERCENT_FORMATTER = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

// Colores del mockup del ticket; enterprise no estaba y va en ámbar.
const PLAN_STYLES: Record<PlanType, { card: string; text: string; bar: string }> = {
  trial: { card: "bg-[#FCE4EC]", text: "text-[#A85577]", bar: "bg-[#E8A9C3]" },
  advance: { card: "bg-[#E3E8F9]", text: "text-[#5468A6]", bar: "bg-[#A3B6E5]" },
  pro: { card: "bg-[#DFF0E4]", text: "text-[#3E7A55]", bar: "bg-[#9AD0AE]" },
  enterprise: { card: "bg-[#FDF0DC]", text: "text-[#A06A1E]", bar: "bg-[#F0C98A]" },
};

export async function OwnersByPlan({ data }: { data: OwnersByPlanData }) {
  const t = await getTranslations("Dashboard.home.ownersByPlan");
  const total = PLAN_ORDER.reduce((sum, plan) => sum + data[plan], 0);
  const share = (plan: PlanType) => (total ? (data[plan] / total) * 100 : 0);

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <h2 className="text-base font-semibold">{t("title")}</h2>

      <div className="mt-2 text-center">
        <p className="text-sm text-muted-foreground">{t("total")}</p>
        <p className="text-5xl font-bold tabular-nums">{NUMBER_FORMATTER.format(total)}</p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        {PLAN_ORDER.map((plan) => (
          <div
            key={plan}
            className={`flex flex-col items-center gap-1 rounded-xl p-4 ${PLAN_STYLES[plan].card} ${PLAN_STYLES[plan].text}`}
          >
            <span className="text-sm font-semibold">{t(`plans.${plan}`)}</span>
            <span className="text-2xl font-bold tabular-nums">{NUMBER_FORMATTER.format(data[plan])}</span>
            <span className="text-sm tabular-nums">{PERCENT_FORMATTER.format(share(plan))}%</span>
          </div>
        ))}
      </div>

      <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        {PLAN_ORDER.map((plan) => (
          <div key={plan} className={PLAN_STYLES[plan].bar} style={{ width: `${share(plan)}%` }} />
        ))}
      </div>

      <div className="mt-5 flex items-center justify-between border-t pt-4 text-sm">
        <span className="text-muted-foreground">{t("abovePlan")}</span>
        <span className="font-bold tabular-nums">{NUMBER_FORMATTER.format(total - data.trial)}</span>
      </div>
    </section>
  );
}
