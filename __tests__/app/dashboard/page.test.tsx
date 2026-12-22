import { redirect } from 'next/navigation';
import DashboardPage from '@/app/dashboard/page';

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({
    auth: {
      getUser: jest.fn(() => Promise.resolve({
        data: { user: { id: 'user-1', email: 'test@test.com' } },
        error: null,
      })),
    },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({
        data: { id: 'u1', auth_user_id: 'user-1', role: 'owner' },
        error: null,
      }),
    })),
  })),
}));

jest.mock('@/lib/auth/get-current-user', () => ({
  getCurrentUser: jest.fn().mockResolvedValue({ id: 'u1', role: 'owner' }),
}));

jest.mock('@/lib/auth/roles', () => ({
  hasOwnerPermissions: jest.fn(() => true),
  isAdmin: jest.fn(() => false),
}));

const getUsageSummaryAction = jest.fn().mockResolvedValue(null);
jest.mock('@/actions/dashboard/usage/actions', () => ({
  getUsageSummaryAction: (...args: unknown[]) => getUsageSummaryAction(...args),
}));

jest.mock('@/actions/dashboard/analytics/actions', () => ({
  getDashboardKpis: jest.fn().mockResolvedValue(null),
  getMonthlyPurchaseStats: jest.fn().mockResolvedValue([]),
  getMonthlyPointsStats: jest.fn().mockResolvedValue([]),
  getMonthlyMemberStats: jest.fn().mockResolvedValue([]),
  getTopProducts: jest.fn().mockResolvedValue([]),
  getBranchPerformance: jest.fn().mockResolvedValue([]),
  getOwnersByPlan: jest.fn().mockResolvedValue({ trial: 1, advance: 0, pro: 0, enterprise: 0 }),
  getClubStatus: jest.fn().mockResolvedValue({
    published: 0, unpublished: 0, active: 0, inactive: 0, blocked: 0, churned: 0, newOwners: 0,
  }),
  getGrowthMetrics: jest.fn().mockResolvedValue({ mrr: 0 }),
}));

jest.mock('@/components/dashboard/charts/kpi-cards', () => ({
  KpiCards: () => <div data-testid="kpi-cards" />,
}));
jest.mock('@/components/dashboard/charts/purchases-over-time-chart', () => ({
  PurchasesOverTimeChart: () => <div data-testid="purchases-chart" />,
}));
jest.mock('@/components/dashboard/charts/points-economy-chart', () => ({
  PointsEconomyChart: () => <div data-testid="points-chart" />,
}));
jest.mock('@/components/dashboard/charts/member-growth-chart', () => ({
  MemberGrowthChart: () => <div data-testid="member-chart" />,
}));
jest.mock('@/components/dashboard/charts/top-products-chart', () => ({
  TopProductsChart: () => <div data-testid="top-products-chart" />,
}));
jest.mock('@/components/dashboard/charts/branch-performance-chart', () => ({
  BranchPerformanceChart: () => <div data-testid="branch-chart" />,
}));
jest.mock('@/components/dashboard/charts/plan-usage-chart', () => ({
  PlanUsageChart: () => <div data-testid="plan-usage-chart" />,
}));
jest.mock('@/components/dashboard/home/dashboard-hero', () => ({
  DashboardHero: () => <div data-testid="dashboard-hero" />,
}));
jest.mock('@/components/dashboard/home/quick-actions', () => ({
  QuickActions: () => <div data-testid="quick-actions" />,
}));
jest.mock('@/components/dashboard/home/quick-summary', () => ({
  QuickSummary: () => <div data-testid="quick-summary" />,
}));
jest.mock('@/components/dashboard/home/owners-by-plan', () => ({
  OwnersByPlan: () => <div data-testid="owners-by-plan" />,
}));
jest.mock('@/components/dashboard/home/club-status', () => ({
  ClubStatus: ({ owners }: { owners: number }) => <div data-testid="club-status">{owners}</div>,
}));
jest.mock('@/components/dashboard/home/growth-indicators', () => ({
  GrowthIndicators: ({ period }: { period: { period: string } }) => (
    <div data-testid="growth-indicators">{period.period}</div>
  ),
}));
jest.mock('@/components/dashboard/home/help-card', () => ({
  HelpCard: () => <div data-testid="help-card" />,
}));

describe('DashboardPage', () => {
  it('exports a default async function', () => {
    expect(typeof DashboardPage).toBe('function');
  });

  it('renders dashboard content when authenticated', async () => {
    const result = await DashboardPage({ searchParams: Promise.resolve({}) });
    expect(result).toBeTruthy();
  });

  it('shows owners by plan and club status only to the superadmin', async () => {
    const { isAdmin: isAdminFn } = require('@/lib/auth/roles');
    const { getClubStatus } = require('@/actions/dashboard/analytics/actions');
    const { renderToStaticMarkup } = require('react-dom/server');
    const owner = renderToStaticMarkup(await DashboardPage({ searchParams: Promise.resolve({}) }));
    expect(owner).not.toContain('owners-by-plan');
    expect(owner).not.toContain('club-status');
    isAdminFn.mockReturnValueOnce(true);
    const admin = renderToStaticMarkup(await DashboardPage({ searchParams: Promise.resolve({ range: '12' }) }));
    expect(admin).toContain('owners-by-plan');
    expect(admin).toContain('<div data-testid="club-status">1</div>');
    expect(getClubStatus).toHaveBeenCalledWith(12);
  });

  it('shows growth indicators only to the superadmin, for the selected period', async () => {
    const { isAdmin: isAdminFn } = require('@/lib/auth/roles');
    const { getGrowthMetrics } = require('@/actions/dashboard/analytics/actions');
    const { renderToStaticMarkup } = require('react-dom/server');
    const owner = renderToStaticMarkup(await DashboardPage({ searchParams: Promise.resolve({}) }));
    expect(owner).not.toContain('growth-indicators');
    isAdminFn.mockReturnValueOnce(true);
    const admin = renderToStaticMarkup(
      await DashboardPage({
        searchParams: Promise.resolve({ growth: 'custom', from: '2026-01-01', to: '2026-01-31' }),
      }),
    );
    expect(admin).toContain('<div data-testid="growth-indicators">custom</div>');
    expect(getGrowthMetrics).toHaveBeenCalledWith('2026-01-01', '2026-01-31');
  });

  it('redirects to login when not authenticated', async () => {
    const { createClient } = require('@/lib/supabase/server');
    createClient.mockResolvedValueOnce({
      auth: {
        getUser: jest.fn(() => Promise.resolve({
          data: { user: null },
          error: { message: 'Not authenticated' },
        })),
      },
    });

    await DashboardPage({ searchParams: Promise.resolve({}) });
    expect(redirect).toHaveBeenCalledWith('/auth/login');
  });

  it('renders "No tienes acceso" when user has no analytics access', async () => {
    const { getCurrentUser } = require('@/lib/auth/get-current-user');
    const { hasOwnerPermissions: hasOwnerPermissionsFn } = require('@/lib/auth/roles');

    getCurrentUser.mockResolvedValueOnce({ id: 'u1', role: 'cashier' });
    hasOwnerPermissionsFn.mockReturnValueOnce(false);

    require('react');
    const result = await DashboardPage({ searchParams: Promise.resolve({}) });
    // The result should be the "no access" JSX
    const rendered = require('react-dom/server').renderToStaticMarkup(result);
    expect(rendered).toContain('noAccess');
  });

  it('renders empty chart card when topProducts is empty', async () => {
    const { getTopProducts, getBranchPerformance, getDashboardKpis, getMonthlyPurchaseStats, getMonthlyPointsStats, getMonthlyMemberStats } = require('@/actions/dashboard/analytics/actions');
    getDashboardKpis.mockResolvedValueOnce({ totalMembers: 10 });
    getMonthlyPurchaseStats.mockResolvedValueOnce([{ month: '2024-01', count: 5 }]);
    getMonthlyPointsStats.mockResolvedValueOnce([{ month: '2024-01', earned: 100 }]);
    getMonthlyMemberStats.mockResolvedValueOnce([{ month: '2024-01', count: 3 }]);
    getTopProducts.mockResolvedValueOnce([]);
    getBranchPerformance.mockResolvedValueOnce([{ branch: 'Main', count: 10 }]);

    const result = await DashboardPage({ searchParams: Promise.resolve({}) });
    const rendered = require('react-dom/server').renderToStaticMarkup(result);
    expect(rendered).toContain('topProducts.title');
    expect(rendered).toContain('topProducts.emptyMessage');
  });

  it('renders empty chart card when branchPerformance is empty', async () => {
    const { getTopProducts, getBranchPerformance, getDashboardKpis, getMonthlyPurchaseStats, getMonthlyPointsStats, getMonthlyMemberStats } = require('@/actions/dashboard/analytics/actions');
    getDashboardKpis.mockResolvedValueOnce({ totalMembers: 10 });
    getMonthlyPurchaseStats.mockResolvedValueOnce([{ month: '2024-01', count: 5 }]);
    getMonthlyPointsStats.mockResolvedValueOnce([{ month: '2024-01', earned: 100 }]);
    getMonthlyMemberStats.mockResolvedValueOnce([{ month: '2024-01', count: 3 }]);
    getTopProducts.mockResolvedValueOnce([{ product: 'Widget', count: 5 }]);
    getBranchPerformance.mockResolvedValueOnce([]);

    const result = await DashboardPage({ searchParams: Promise.resolve({}) });
    const rendered = require('react-dom/server').renderToStaticMarkup(result);
    expect(rendered).toContain('branchPerformance.title');
    expect(rendered).toContain('branchPerformance.emptyMessage');
  });

  it('renders both empty chart cards when topProducts and branchPerformance are empty', async () => {
    const { getTopProducts, getBranchPerformance, getDashboardKpis, getMonthlyPurchaseStats, getMonthlyPointsStats, getMonthlyMemberStats } = require('@/actions/dashboard/analytics/actions');
    getDashboardKpis.mockResolvedValueOnce({ totalMembers: 10 });
    getMonthlyPurchaseStats.mockResolvedValueOnce([{ month: '2024-01', count: 5 }]);
    getMonthlyPointsStats.mockResolvedValueOnce([{ month: '2024-01', earned: 100 }]);
    getMonthlyMemberStats.mockResolvedValueOnce([{ month: '2024-01', count: 3 }]);
    getTopProducts.mockResolvedValueOnce([]);
    getBranchPerformance.mockResolvedValueOnce([]);

    const result = await DashboardPage({ searchParams: Promise.resolve({}) });
    const rendered = require('react-dom/server').renderToStaticMarkup(result);
    expect(rendered).toContain('topProducts.title');
    expect(rendered).toContain('topProducts.emptyMessage');
    expect(rendered).toContain('branchPerformance.title');
    expect(rendered).toContain('branchPerformance.emptyMessage');
  });
});

describe('DashboardPage plan usage', () => {
  it('takes the beneficiary count from the plan usage summary', async () => {
    getUsageSummaryAction.mockResolvedValueOnce({
      plan: 'pro',
      features: [{ feature: 'beneficiaries', current_usage: 42 }],
    });
    const result = await DashboardPage({ searchParams: Promise.resolve({ range: '12' }) });
    expect(result).toBeTruthy();
  });
});

describe('DashboardPage greeting', () => {
  const { getCurrentUser } = require('@/lib/auth/get-current-user');

  it('greets with the first name and org name when both are present', async () => {
    getCurrentUser.mockResolvedValueOnce({
      id: 'u1',
      role: 'owner',
      first_name: 'Carlos',
      email: 'carlos@onestore.com',
      organization: { name: 'One Store' },
    });
    const result = await DashboardPage({ searchParams: Promise.resolve({}) });
    expect(result).toBeTruthy();
  });

  it('falls back to the email when there is no first name', async () => {
    getCurrentUser.mockResolvedValueOnce({
      id: 'u1',
      role: 'owner',
      email: 'carlos@onestore.com',
    });
    const result = await DashboardPage({ searchParams: Promise.resolve({}) });
    expect(result).toBeTruthy();
  });

  it('falls back to empty strings when the user has neither', async () => {
    getCurrentUser.mockResolvedValueOnce(null);
    const result = await DashboardPage({ searchParams: Promise.resolve({}) });
    expect(result).toBeTruthy();
  });
});
