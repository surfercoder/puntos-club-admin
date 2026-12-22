import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { hasOwnerPermissions, isAdmin } from "@/lib/auth/roles";
import { getUsageSummaryAction } from "@/actions/dashboard/usage/actions";
import {
  getDashboardKpis,
  getMonthlyPurchaseStats,
  getMonthlyPointsStats,
  getMonthlyMemberStats,
  getTopProducts,
  getBranchPerformance,
  getOwnersByPlan,
  getClubStatus,
  getGrowthMetrics,
} from "@/actions/dashboard/analytics/actions";
import { KpiCards } from "@/components/dashboard/charts/kpi-cards";
import { PurchasesOverTimeChart } from "@/components/dashboard/charts/purchases-over-time-chart";
import { PointsEconomyChart } from "@/components/dashboard/charts/points-economy-chart";
import { MemberGrowthChart } from "@/components/dashboard/charts/member-growth-chart";
import { TopProductsChart } from "@/components/dashboard/charts/top-products-chart";
import { BranchPerformanceChart } from "@/components/dashboard/charts/branch-performance-chart";
import { PlanUsageChart } from "@/components/dashboard/charts/plan-usage-chart";
import { DashboardHero } from "@/components/dashboard/home/dashboard-hero";
import { OwnersByPlan } from "@/components/dashboard/home/owners-by-plan";
import { ClubStatus } from "@/components/dashboard/home/club-status";
import { GrowthIndicators } from "@/components/dashboard/home/growth-indicators";
import { HelpCard } from "@/components/dashboard/home/help-card";
import { QuickActions } from "@/components/dashboard/home/quick-actions";
import { QuickSummary, type QuickSummaryData } from "@/components/dashboard/home/quick-summary";
import { parseDashboardRange, parseGrowthPeriod, type GrowthPeriod } from "@/lib/utils";

const MEMBER_GROWTH_MONTHS = 12;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; growth?: string; from?: string; to?: string }>;
}) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data?.user) {
    redirect("/auth/login");
  }

  const [t, currentUser, resolvedSearchParams] = await Promise.all([
    getTranslations("Dashboard.analytics"),
    getCurrentUser(),
    searchParams,
  ]);
  const hasAnalyticsAccess = hasOwnerPermissions(currentUser);

  if (!hasAnalyticsAccess) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-4 pt-0">
        <p className="text-muted-foreground text-sm">
          {t("noAccess")}
        </p>
      </div>
    );
  }

  const months = parseDashboardRange(resolvedSearchParams?.range);
  const growthPeriod = parseGrowthPeriod(resolvedSearchParams);

  const [
    kpis,
    monthlyPurchases,
    monthlyPoints,
    monthlyMembers,
    topProducts,
    branchPerformance,
    usageSummary,
    superadminHome,
  ] = await Promise.all([
    getDashboardKpis(),
    getMonthlyPurchaseStats(months),
    getMonthlyPointsStats(months),
    getMonthlyMemberStats(MEMBER_GROWTH_MONTHS),
    getTopProducts(8),
    getBranchPerformance(),
    getUsageSummaryAction(),
    isAdmin(currentUser) ? getSuperadminHome(months, growthPeriod) : null,
  ]);

  return (
    <div className="flex flex-1 flex-col gap-6 pb-4 pt-2">
      <DashboardHero
        firstName={currentUser?.first_name ?? currentUser?.email ?? ""}
        organizationName={currentUser?.organization?.name ?? "PuntosClub"}
        range={months}
      />

      {superadminHome && (
        <SuperadminHome {...superadminHome} period={growthPeriod} range={months} />
      )}

      {kpis && <KpiCards data={kpis} />}

      {/* La columna 4 es el rail del mockup: cada tarjeta arranca en la misma
          fila que el bloque de gráficos que tiene al lado. */}
      <div className="grid items-start gap-4 xl:grid-cols-4">
        <div className="grid gap-4 md:grid-cols-2 xl:col-span-3">
          <PurchasesOverTimeChart data={monthlyPurchases} months={months} />
          <PointsEconomyChart data={monthlyPoints} months={months} />
        </div>
        <QuickActions />

        <div className="xl:col-span-3">
          <MemberGrowthChart data={monthlyMembers} />
        </div>
        <QuickSummary
          months={months}
          data={quickSummaryData(kpis, monthlyPoints, usageSummary)}
        />

        <div className="grid gap-4 md:grid-cols-2 xl:col-span-3">
          {topProducts.length > 0 ? (
            <TopProductsChart data={topProducts} />
          ) : (
            <EmptyChartCard
              title={t("topProducts.title")}
              message={t("topProducts.emptyMessage")}
            />
          )}
          {branchPerformance.length > 0 ? (
            <BranchPerformanceChart data={branchPerformance} />
          ) : (
            <EmptyChartCard
              title={t("branchPerformance.title")}
              message={t("branchPerformance.emptyMessage")}
            />
          )}
        </div>
        <HelpCard />
      </div>

      {usageSummary && <PlanUsageChart data={usageSummary} />}
    </div>
  );
}

function quickSummaryData(
  kpis: Awaited<ReturnType<typeof getDashboardKpis>>,
  monthlyPoints: Awaited<ReturnType<typeof getMonthlyPointsStats>>,
  usageSummary: Awaited<ReturnType<typeof getUsageSummaryAction>>,
): QuickSummaryData {
  const activeBeneficiaries = kpis?.total_active_members ?? 0;
  const totalBeneficiaries = usageSummary?.features.find(
    (f) => f.feature === "beneficiaries",
  )?.current_usage;
  return {
    availablePoints: kpis?.points_in_circulation ?? 0,
    pointsGranted: monthlyPoints.reduce((sum, m) => sum + m.points_earned, 0),
    pointsRedeemed: monthlyPoints.reduce((sum, m) => sum + m.points_redeemed, 0),
    totalBeneficiaries: totalBeneficiaries ?? activeBeneficiaries,
    activeBeneficiaries,
  };
}

async function getSuperadminHome(months: number, period: GrowthPeriod) {
  const [ownersByPlan, clubStatus, growthMetrics] = await Promise.all([
    getOwnersByPlan(),
    getClubStatus(months),
    getGrowthMetrics(period.from, period.to),
  ]);
  return { ownersByPlan, clubStatus, growthMetrics };
}

function SuperadminHome({
  ownersByPlan,
  clubStatus,
  growthMetrics,
  period,
  range,
}: Awaited<ReturnType<typeof getSuperadminHome>> & { period: GrowthPeriod; range: number }) {
  return (
    <>
      <OwnersByPlan data={ownersByPlan} />
      <ClubStatus
        data={clubStatus}
        owners={Object.values(ownersByPlan).reduce((sum, n) => sum + n, 0)}
      />
      {growthMetrics && <GrowthIndicators data={growthMetrics} period={period} range={range} />}
    </>
  );
}

function EmptyChartCard({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-6 shadow-sm">
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="flex flex-1 items-center justify-center py-12">
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
    </div>
  );
}
