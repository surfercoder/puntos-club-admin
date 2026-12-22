import { render, screen } from '@testing-library/react';
import CouponPage from '@/app/dashboard/coupon/page';

const mockOrder = jest.fn();
const mockGetUser = jest.fn();
const mockIsAdmin = jest.fn();
jest.mock('next-intl/server', () => ({ getTranslations: jest.fn(() => Promise.resolve((key: string) => key)) }));
jest.mock('next/navigation', () => ({ notFound: jest.fn(() => { throw new Error('NOT_FOUND'); }) }));
jest.mock('@/lib/auth/get-current-user', () => ({ getCurrentUser: () => mockGetUser() }));
jest.mock('@/lib/auth/roles', () => ({ isAdmin: (u: unknown) => mockIsAdmin(u) }));
jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({ from: () => ({ select: () => ({ order: mockOrder }) }) })),
}));
jest.mock('@/components/dashboard/coupon/coupon-form', () => ({
  CouponForm: () => <div data-testid="coupon-form" />,
  DeleteCouponButton: ({ code }: { code: string }) => <button>delete {code}</button>,
}));

const ROW = {
  id: 1, code: 'PUNTOS2027', percent_off: 20, discount_months: 3, plans: ['advance', 'pro'],
  starts_on: '2026-12-01', ends_on: '2026-12-31', subscription: [{ count: 4 }],
};

describe('CouponPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({ id: 1 });
    mockIsAdmin.mockReturnValue(true);
  });

  it('is only for the platform admin', async () => {
    mockIsAdmin.mockReturnValue(false);
    await expect(CouponPage()).rejects.toThrow('NOT_FOUND');
    mockGetUser.mockResolvedValue(null);
    await expect(CouponPage()).rejects.toThrow('NOT_FOUND');
  });

  it('shows the error state', async () => {
    mockOrder.mockResolvedValue({ data: null, error: { message: 'x' } });
    render(await CouponPage());
    expect(screen.getByText('error')).toBeInTheDocument();
  });

  it('lists coupons with their uses, and the empty state', async () => {
    mockOrder.mockResolvedValue({ data: [ROW, { ...ROW, id: 2, code: 'B', subscription: [] }], error: null });
    render(await CouponPage());
    expect(screen.getByText('PUNTOS2027')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('delete B')).toBeInTheDocument();

    mockOrder.mockResolvedValue({ data: [], error: null });
    render(await CouponPage());
    expect(screen.getByText('empty')).toBeInTheDocument();
  });
});
