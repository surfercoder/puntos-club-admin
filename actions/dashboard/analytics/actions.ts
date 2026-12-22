"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { PLAN_ORDER } from "@/lib/plans/config";
import { CLUB_ACTIVITY_DAYS } from "@/lib/utils";
import type { PlanType } from "@/types/plan";

export type MonthlyPurchaseStat = {
  month: string;
  revenue: number;
  points_earned: number;
  purchase_count: number;
};

export type MonthlyPointsStat = {
  month: string;
  points_earned: number;
  points_redeemed: number;
};

export type MonthlyMemberStat = {
  month: string;
  new_members: number;
  total_members: number;
};

export type TopProductStat = {
  name: string;
  redemptions: number;
  points_used: number;
};

export type BranchPerformanceStat = {
  branch: string;
  revenue: number;
  purchase_count: number;
};

export type DashboardKpis = {
  total_active_members: number;
  revenue_this_month: number;
  purchases_this_month: number;
  points_in_circulation: number;
  redemptions_this_month: number;
  points_redeemed_this_month: number;
};

async function getOrgId(): Promise<number | null> {
  const user = await getCurrentUser();
  return user?.organization_id ? Number(user.organization_id) : null;
}

export async function getDashboardKpis(): Promise<DashboardKpis | null> {
  const orgId = await getOrgId();
  if (!orgId) return null;

  const supabase = await createClient();
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const [membersRes, revenueRes, pointsCirculationRes, redemptionsRes] = await Promise.all([
    supabase
      .from("beneficiary_organization")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("is_active", true),

    supabase
      .from("purchase")
      .select("total_amount")
      .eq("organization_id", orgId)
      .neq("status", "cancelled")
      .gte("purchase_date", startOfMonth),

    supabase
      .from("beneficiary_organization")
      .select("available_points")
      .eq("organization_id", orgId)
      .eq("is_active", true),

    supabase
      .from("redemption")
      .select("points_used")
      .eq("organization_id", orgId)
      .neq("status", "cancelled")
      .gte("redemption_date", startOfMonth),
  ]);

  const revenue_this_month = (revenueRes.data ?? []).reduce(
    (sum, p) => sum + (p.total_amount ?? 0),
    0
  );
  const points_in_circulation = (pointsCirculationRes.data ?? []).reduce(
    (sum, b) => sum + (b.available_points ?? 0),
    0
  );
  const points_redeemed_this_month = (redemptionsRes.data ?? []).reduce(
    (sum, r) => sum + (r.points_used ?? 0),
    0
  );

  return {
    total_active_members: membersRes.count ?? 0,
    revenue_this_month,
    purchases_this_month: revenueRes.data?.length ?? 0,
    points_in_circulation,
    redemptions_this_month: redemptionsRes.data?.length ?? 0,
    points_redeemed_this_month,
  };
}

export async function getMonthlyPurchaseStats(
  months = 6
): Promise<MonthlyPurchaseStat[]> {
  const orgId = await getOrgId();
  if (!orgId) return [];

  const supabase = await createClient();
  const now = new Date();
  const since = new Date(now.getFullYear(), now.getMonth() - months + 1, 1);

  const { data, error } = await supabase
    .from("purchase")
    .select("purchase_date, total_amount, points_earned")
    .eq("organization_id", orgId)
    .neq("status", "cancelled")
    .gte("purchase_date", since.toISOString())
    .order("purchase_date", { ascending: true });

  if (error || !data) return [];

  const grouped: Record<string, MonthlyPurchaseStat> = {};
  for (const row of data) {
    const d = new Date(row.purchase_date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleString("es-AR", { month: "short", year: "2-digit" });
    if (!grouped[key]) {
      grouped[key] = { month: label, revenue: 0, points_earned: 0, purchase_count: 0 };
    }
    grouped[key].revenue += row.total_amount ?? 0;
    grouped[key].points_earned += row.points_earned ?? 0;
    grouped[key].purchase_count += 1;
  }

  return fillMissingMonths(grouped, months, (label) => ({
    month: label,
    revenue: 0,
    points_earned: 0,
    purchase_count: 0,
  }));
}

export async function getMonthlyPointsStats(
  months = 6
): Promise<MonthlyPointsStat[]> {
  const orgId = await getOrgId();
  if (!orgId) return [];

  const supabase = await createClient();
  const now = new Date();
  const since = new Date(now.getFullYear(), now.getMonth() - months + 1, 1);

  const [purchasesRes, redemptionsRes] = await Promise.all([
    supabase
      .from("purchase")
      .select("purchase_date, points_earned")
      .eq("organization_id", orgId)
      .neq("status", "cancelled")
      .gte("purchase_date", since.toISOString()),
    supabase
      .from("redemption")
      .select("redemption_date, points_used")
      .eq("organization_id", orgId)
      .neq("status", "cancelled")
      .gte("redemption_date", since.toISOString()),
  ]);

  const grouped: Record<string, MonthlyPointsStat> = {};

  for (const row of purchasesRes.data ?? []) {
    const d = new Date(row.purchase_date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleString("es-AR", { month: "short", year: "2-digit" });
    if (!grouped[key]) grouped[key] = { month: label, points_earned: 0, points_redeemed: 0 };
    grouped[key].points_earned += row.points_earned ?? 0;
  }

  for (const row of redemptionsRes.data ?? []) {
    const d = new Date(row.redemption_date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleString("es-AR", { month: "short", year: "2-digit" });
    if (!grouped[key]) grouped[key] = { month: label, points_earned: 0, points_redeemed: 0 };
    grouped[key].points_redeemed += row.points_used ?? 0;
  }

  return fillMissingMonths(grouped, months, (label) => ({
    month: label,
    points_earned: 0,
    points_redeemed: 0,
  }));
}

export async function getMonthlyMemberStats(
  months = 12
): Promise<MonthlyMemberStat[]> {
  const orgId = await getOrgId();
  if (!orgId) return [];

  const supabase = await createClient();
  const now = new Date();
  const since = new Date(now.getFullYear(), now.getMonth() - months + 1, 1);

  const { data, error } = await supabase
    .from("beneficiary_organization")
    .select("joined_date")
    .eq("organization_id", orgId)
    .gte("joined_date", since.toISOString())
    .order("joined_date", { ascending: true });

  if (error || !data) return [];

  const grouped: Record<string, { month: string; new_members: number }> = {};

  for (const row of data) {
    const d = new Date(row.joined_date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleString("es-AR", { month: "short", year: "2-digit" });
    if (!grouped[key]) grouped[key] = { month: label, new_members: 0 };
    grouped[key].new_members += 1;
  }

  const filled = fillMissingMonths(grouped, months, (label) => ({
    month: label,
    new_members: 0,
  }));

  let cumulative = 0;
  return filled.map((item) => {
    cumulative += item.new_members;
    return { ...item, total_members: cumulative };
  });
}

export async function getTopProducts(limit = 8): Promise<TopProductStat[]> {
  const orgId = await getOrgId();
  if (!orgId) return [];

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("redemption")
    .select(`
      points_used,
      quantity,
      product:product(name, organization_id)
    `)
    .eq("organization_id", orgId)
    .neq("status", "cancelled")
    .not("product_id", "is", null);

  if (error || !data) return [];

  const grouped: Record<string, TopProductStat> = {};
  for (const row of data) {
    const product = Array.isArray(row.product) ? row.product[0] : row.product;
    if (!product || product.organization_id !== orgId) continue;
    const name = product.name ?? "Unknown";
    if (!grouped[name]) grouped[name] = { name, redemptions: 0, points_used: 0 };
    grouped[name].redemptions += row.quantity ?? 1;
    grouped[name].points_used += row.points_used ?? 0;
  }

  return Object.values(grouped)
    .sort((a, b) => b.redemptions - a.redemptions)
    .slice(0, limit);
}

export async function getBranchPerformance(): Promise<BranchPerformanceStat[]> {
  const orgId = await getOrgId();
  if (!orgId) return [];

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("purchase")
    .select(`
      total_amount,
      branch:branch(name)
    `)
    .eq("organization_id", orgId)
    .neq("status", "cancelled")
    .not("branch_id", "is", null);

  if (error || !data) return [];

  const grouped: Record<string, BranchPerformanceStat> = {};
  for (const row of data) {
    const branch = Array.isArray(row.branch) ? row.branch[0] : row.branch;
    const name = branch?.name ?? "Sin sucursal";
    if (!grouped[name]) grouped[name] = { branch: name, revenue: 0, purchase_count: 0 };
    grouped[name].revenue += row.total_amount ?? 0;
    grouped[name].purchase_count += 1;
  }

  return Object.values(grouped).sort((a, b) => b.revenue - a.revenue);
}

function fillMissingMonths<T extends { month: string }>(
  grouped: Record<string, T>,
  months: number,
  createEmpty: (label: string) => T
): T[] {
  const result: T[] = [];
  const now = new Date();

  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleString("es-AR", { month: "short", year: "2-digit" });
    result.push(grouped[key] ?? createEmpty(label));
  }

  return result;
}

export type OwnersByPlan = Record<PlanType, number>;

/**
 * Superadmin: owners registrados agrupados por el plan de su organizacion.
 * La RLS (has_admin_portal_access) es la que deja al admin ver todas las orgs.
 */
export async function getOwnersByPlan(): Promise<OwnersByPlan> {
  const counts = Object.fromEntries(PLAN_ORDER.map((plan) => [plan, 0])) as OwnersByPlan;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_user")
    .select("organization:organization(plan), role:user_role!inner(name)")
    .eq("role.name", "owner");

  if (error || !data) return counts;

  for (const row of data) {
    const org = Array.isArray(row.organization) ? row.organization[0] : row.organization;
    const plan = org?.plan as PlanType | undefined;
    if (plan && plan in counts) counts[plan] += 1;
  }
  return counts;
}

export type ClubStatus = {
  published: number;
  unpublished: number;
  active: number;
  inactive: number;
  blocked: number;
  churned: number;
  newOwners: number;
};

/**
 * Superadmin: estado de cada club (organization).
 * - Con actividad: alguna venta o canje no cancelado en los últimos CLUB_ACTIVITY_DAYS días.
 * - Bloqueado: oculto por el superadmin o con la suscripción de MP en `paused` (deuda).
 * - Dado de baja: canceló la suscripción y volvió a trial (ver lib/platform-alerts.ts).
 * - Nuevos owners: altas desde el inicio del período seleccionado.
 * Los embeds traen como mucho una fila por club, así que no hay tope de filas que trunque.
 */
export async function getClubStatus(months = 6): Promise<ClubStatus> {
  const status: ClubStatus = {
    published: 0,
    unpublished: 0,
    active: 0,
    inactive: 0,
    blocked: 0,
    churned: 0,
    newOwners: 0,
  };
  const supabase = await createClient();
  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth() - months + 1, 1).toISOString();
  const activeSince = new Date(now.getTime() - CLUB_ACTIVITY_DAYS * 86_400_000).toISOString();

  const [orgsRes, ownersRes] = await Promise.all([
    supabase
      .from("organization")
      .select(
        "plan, published_at, hidden_by_admin, purchase(id), redemption(id), subscription(status)",
      )
      .neq("purchase.status", "cancelled")
      .gte("purchase.purchase_date", activeSince)
      .limit(1, { referencedTable: "purchase" })
      .neq("redemption.status", "cancelled")
      .gte("redemption.redemption_date", activeSince)
      .limit(1, { referencedTable: "redemption" })
      .order("created_at", { referencedTable: "subscription", ascending: false })
      .limit(1, { referencedTable: "subscription" }),
    supabase
      .from("app_user")
      .select("id, role:user_role!inner(name)", { count: "exact", head: true })
      .eq("role.name", "owner")
      .gte("created_at", periodStart),
  ]);

  status.newOwners = ownersRes.count ?? 0;

  for (const org of orgsRes.data ?? []) {
    const subscription = org.subscription?.[0]?.status;
    if (org.published_at) status.published += 1;
    else status.unpublished += 1;
    if (org.purchase?.length || org.redemption?.length) status.active += 1;
    else status.inactive += 1;
    if (org.hidden_by_admin || subscription === "paused") status.blocked += 1;
    if (subscription === "cancelled" && org.plan === "trial") status.churned += 1;
  }
  return status;
}

export type GrowthMetrics = {
  beneficiaries_total: number;
  beneficiaries_new: number;
  beneficiaries_active: number;
  purchases: number;
  redemptions: number;
  mrr: number;
  subscriptions_new: number;
  subscriptions_cancelled: number;
};

/**
 * Superadmin: indicadores generales de crecimiento entre dos días (inclusive).
 * La RPC rechaza a cualquiera que no sea platform admin; si falla, no se muestra la sección.
 */
export async function getGrowthMetrics(from: string, to: string): Promise<GrowthMetrics | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_growth_metrics", {
    p_from: from,
    p_to: to,
  });
  if (error || !data) return null;
  return data as GrowthMetrics;
}
