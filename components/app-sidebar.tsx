"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  MapPin,
  Smartphone,
  UserCog,
  HeartHandshake,
  Building,
  Store,
  Building2,
  BellMinus,
  Trophy,
  Package,
  CreditCard,
  BellRing,
  Megaphone,
  MessagesSquare,
  KeyRound,
  Ticket,
  TicketPercent,
  Shield,
  Users,
  HandHeart,
  Star,
  Gift,
  Coins,
  Settings,
  LayoutDashboard,
  Map,
  PieChart,
  Frame,
  ShoppingCart,
  QrCode,
  Wallet,
  Gauge,
  SlidersHorizontal,
  Home,
  Radar,
} from "lucide-react"
import { useTranslations } from "next-intl"

import { NavMain } from "@/components/nav-main"
import { NavProjects } from "@/components/nav-projects"
import { NavUser } from "@/components/nav-user"
import { OrgSwitcher, type OrgSwitcherOrg } from "@/components/org-switcher"
import { PlanBadge } from "@/components/plan-badge"
import { PublicationStatusCard } from "@/components/publication-status-card"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"
import { isNavItemActive } from "@/lib/utils"

export type DashboardSidebarUser = {
  name: string
  email: string
  avatar?: string
}

type DashboardSidebarPortalMode = "admin" | "org"

export function AppSidebar({
  user,
  userRole,
  orgs,
  activeOrgId,
  onChangeOrg,
  onLogout,
  portalMode,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  user: DashboardSidebarUser
  userRole: string | null
  orgs: OrgSwitcherOrg[]
  activeOrgId: string | null
  onChangeOrg: (orgId: string) => void
  onLogout: () => void
  portalMode: DashboardSidebarPortalMode
}) {
  const t = useTranslations("Sidebar")
  const pathname = usePathname()

  const navMain = (() => {
    const isOwnerOrCollaborator = userRole === "owner" || userRole === "collaborator"

    if (portalMode === "admin") {
      const adminEntities = [
        { title: t("addresses"), url: "/dashboard/address", icon: MapPin },

        { title: t("appUsers"), url: "/dashboard/app_user", icon: Smartphone },
        { title: t("usersByOrg"), url: "/dashboard/app_user_organization", icon: UserCog },
        { title: t("beneficiaries"), url: "/dashboard/beneficiary", icon: HeartHandshake },
        { title: t("beneficiaryOrgs"), url: "/dashboard/beneficiary_organization", icon: Building },
        { title: t("branches"), url: "/dashboard/branch", icon: Store },
        { title: t("notificationLimits"), url: "/dashboard/organization_notification_limits", icon: BellMinus },
        { title: t("orgPlanLimits"), url: "/dashboard/organization_plan_limits", icon: SlidersHorizontal },
        { title: t("organizations"), url: "/dashboard/organization", icon: Building2 },
        { title: t("planLimits"), url: "/dashboard/plan_limits", icon: Gauge },
        { title: t("pointsRules"), url: "/dashboard/points-rules", icon: Trophy },
        { title: t("products"), url: "/dashboard/product", icon: Package },
        { title: t("purchases"), url: "/dashboard/purchase", icon: CreditCard },
        { title: t("pushNotifications"), url: "/dashboard/push_notifications", icon: BellRing },
        { title: t("pushTokens"), url: "/dashboard/push_tokens", icon: KeyRound },
        { title: t("platformMessages"), url: "/dashboard/messages", icon: MessagesSquare },
        { title: t("platformBroadcasts"), url: "/dashboard/broadcasts", icon: Megaphone },
        { title: t("redemptions"), url: "/dashboard/redemption", icon: Ticket },
        { title: t("coupons"), url: "/dashboard/coupon", icon: TicketPercent },
        { title: t("subscriptions"), url: "/dashboard/subscription", icon: Wallet },
        { title: t("userRoles"), url: "/dashboard/user-role", icon: Shield },
      ]
        .slice()
        .sort((a, b) => a.title.localeCompare(b.title))

      return [
        {
          title: t("opportunities"),
          url: "/dashboard/opportunities",
          icon: Radar,
          items: [
            { title: t("opportunitiesActivation"), url: "/dashboard/opportunities/activacion" },
            { title: t("opportunitiesGrowth"), url: "/dashboard/opportunities/crecimiento" },
            { title: t("opportunitiesLowUsage"), url: "/dashboard/opportunities/baja-utilizacion" },
            { title: t("opportunitiesRetention"), url: "/dashboard/opportunities/retencion" },
          ],
        },
        ...adminEntities,
      ]
    }

    if (isOwnerOrCollaborator) {
      // Orden y agrupación definidos por negocio (ticket "ordenar el home"):
      // no se ordena alfabéticamente, la posición es intencional.
      return [
        { title: t("beneficiaries"), url: "/dashboard/beneficiary", icon: HandHeart },
        {
          title: t("pointsAssignment"),
          url: "/dashboard/purchase",
          icon: Coins,
          isActive: true,
          items: [
            { title: t("assignments"), url: "/dashboard/purchase" },
            { title: t("virtualCashier"), url: "/dashboard/purchase/create" },
            { title: t("createCashiers"), url: "/dashboard/cashiers" },
            { title: t("createBranches"), url: "/dashboard/branch" },
          ],
        },
        { title: t("rewards"), url: "/dashboard/product", icon: Package },
        { title: t("redemptions"), url: "/dashboard/redemption", icon: Gift },
        { title: t("pointsRulesAndCampaigns"), url: "/dashboard/points-rules", icon: Trophy },
        { title: t("notificationsAndComms"), url: "/dashboard/notifications", icon: Megaphone },
        { title: t("myQrs"), url: "/dashboard/qr", icon: QrCode },
        {
          title: t("settings"),
          url: "/dashboard/settings/organization",
          icon: Settings,
          isActive: true,
          items: [
            { title: t("generalSettings"), url: "/dashboard/settings/organization" },
            { title: t("collaborators"), url: "/dashboard/collaborators" },
            { title: t("profile"), url: "/dashboard/profile" },
            { title: t("help"), url: "/dashboard/settings/help" },
          ],
        },
      ]
    }

    return [
      {
        title: t("summary"),
        url: "/dashboard",
        icon: LayoutDashboard,
        isActive: true,
        items: [{ title: t("panel"), url: "/dashboard" }],
      },
      {
        title: t("points"),
        url: "/dashboard/points-rules",
        icon: Star,
        items: [
          { title: t("pointsRules"), url: "/dashboard/points-rules" },
          { title: t("redemptions"), url: "/dashboard/redemption" },
        ],
      },
      {
        title: t("clients"),
        url: "/dashboard/beneficiary",
        icon: Users,
        items: [
          { title: t("beneficiaries"), url: "/dashboard/beneficiary" },
          { title: t("beneficiaryOrgs"), url: "/dashboard/beneficiary_organization" },
        ],
      },
      {
        title: t("sales"),
        url: "/dashboard/purchase",
        icon: ShoppingCart,
        items: [{ title: t("purchases"), url: "/dashboard/purchase" }],
      },
      {
        title: t("settings"),
        url: "/dashboard/branch",
        icon: Store,
        items: [
          { title: t("branches"), url: "/dashboard/branch" },
          { title: t("addresses"), url: "/dashboard/address" },
          { title: t("products"), url: "/dashboard/product" },
          { title: t("usersByOrg"), url: "/dashboard/app_user_organization" },
        ],
      },
    ]
  })()

  const projects = [
    {
      name: t("designEngineering"),
      url: "#",
      icon: Frame,
    },
    {
      name: t("salesMarketing"),
      url: "#",
      icon: PieChart,
    },
    {
      name: t("travel"),
      url: "#",
      icon: Map,
    },
  ]

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        {portalMode === "org" && (
          <OrgSwitcher
            orgs={orgs}
            activeOrgId={activeOrgId}
            onChangeOrg={onChangeOrg}
          />
        )}
        {portalMode === "org" && activeOrgId && (userRole === "owner" || userRole === "collaborator") && (
          <PublicationStatusCard key={activeOrgId} activeOrgId={activeOrgId} />
        )}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                tooltip={t("home")}
                isActive={isNavItemActive(pathname, "/dashboard")}
              >
                <Link href="/dashboard">
                  <Home />
                  <span>{t("home")}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <NavMain items={navMain} />
        {portalMode !== "admin" && userRole !== "owner" && userRole !== "collaborator" && (
          <NavProjects projects={projects} />
        )}
      </SidebarContent>
      <SidebarFooter>
        {portalMode === "org" && <PlanBadge />}
        <NavUser user={user} onLogout={onLogout} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
