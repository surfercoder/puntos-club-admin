const mockRequireAdmin = jest.fn();
jest.mock('@/lib/auth/require-user', () => ({ requirePlatformAdmin: () => mockRequireAdmin() }));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));

const mockInsert = jest.fn();
const mockDeleteEq = jest.fn();
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({ insert: mockInsert, delete: () => ({ eq: mockDeleteEq }) }),
  }),
}));

import { createCoupon, deleteCoupon } from '@/actions/dashboard/coupon/actions';

const VALID = {
  code: 'puntos2027', percent_off: '20', discount_months: '3',
  plans: ['advance', 'pro'], starts_on: '2026-12-01', ends_on: '2026-12-31',
};

beforeEach(() => jest.clearAllMocks());

describe('createCoupon', () => {
  it('requires a platform admin', async () => {
    mockRequireAdmin.mockRejectedValueOnce(new Error('db.forbidden'));
    await expect(createCoupon(VALID)).rejects.toThrow('db.forbidden');
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('inserts the normalized coupon', async () => {
    mockInsert.mockResolvedValueOnce({ error: null });
    expect(await createCoupon(VALID)).toEqual({});
    expect(mockInsert).toHaveBeenCalledWith({ ...VALID, code: 'PUNTOS2027', percent_off: 20, discount_months: 3 });
  });

  it.each([
    { ...VALID, percent_off: '0' },
    { ...VALID, plans: [] },
    { ...VALID, code: 'a b' },
    { ...VALID, ends_on: '2026-11-01' },
  ])('rejects an invalid form %#', async (input) => {
    expect(await createCoupon(input)).toEqual({ error: 'coupon.invalidForm' });
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('maps a duplicate code and any other db error', async () => {
    mockInsert.mockResolvedValueOnce({ error: { code: '23505' } });
    expect(await createCoupon(VALID)).toEqual({ error: 'coupon.duplicate' });
    mockInsert.mockResolvedValueOnce({ error: { code: 'XX' } });
    expect(await createCoupon(VALID)).toEqual({ error: 'coupon.saveFailed' });
  });
});

describe('deleteCoupon', () => {
  it('deletes, refuses a coupon in use, and maps other errors', async () => {
    mockDeleteEq.mockResolvedValueOnce({ error: null });
    expect(await deleteCoupon(9)).toEqual({});
    expect(mockDeleteEq).toHaveBeenCalledWith('id', 9);
    mockDeleteEq.mockResolvedValueOnce({ error: { code: '23503' } });
    expect(await deleteCoupon(9)).toEqual({ error: 'coupon.inUse' });
    mockDeleteEq.mockResolvedValueOnce({ error: { code: 'XX' } });
    expect(await deleteCoupon(9)).toEqual({ error: 'coupon.saveFailed' });
  });
});
