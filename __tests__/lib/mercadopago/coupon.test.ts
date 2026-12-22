import { addMonths, couponIdFromExternalRef, findUsableCoupon } from '@/lib/mercadopago/coupon';
import { couponAmount } from '@/lib/plans/config';

const ROW = {
  id: 9, code: 'PUNTOS2027', percent_off: 20, discount_months: 3,
  plans: ['advance'], starts_on: '2026-12-01', ends_on: '2026-12-31',
};

function makeAdmin(row: unknown, usedCount = 0) {
  const codeEq = jest.fn(() => ({ maybeSingle: () => Promise.resolve({ data: row }) }));
  const admin = {
    from: (table: string) => ({
      select: () =>
        table === 'coupon'
          ? { eq: codeEq }
          : { eq: () => ({ eq: () => Promise.resolve({ count: usedCount }) }) },
    }),
  };
  return { admin: admin as never, codeEq };
}

// 22/12 21:00 en Argentina = 23/12 00:00 UTC: tiene que contar como 22.
const NOW = new Date('2026-12-23T00:00:00Z');

describe('findUsableCoupon', () => {
  it('normalizes the code and returns the coupon', async () => {
    const { admin, codeEq } = makeAdmin(ROW);
    expect(await findUsableCoupon(admin, ' puntos2027 ', 'advance', 42, NOW)).toEqual({
      coupon: { id: 9, code: 'PUNTOS2027', percent_off: 20, discount_months: 3 },
    });
    expect(codeEq).toHaveBeenCalledWith('code', 'PUNTOS2027');
  });

  it.each([
    ['unknown', null, NOW],
    ['not started', ROW, new Date('2026-11-30T12:00:00Z')],
    ['expired', ROW, new Date('2027-01-01T12:00:00Z')],
  ])('is invalid when %s', async (_label, row, now) => {
    const { admin } = makeAdmin(row);
    expect(await findUsableCoupon(admin, 'X', 'advance', 42, now)).toEqual({ error: 'coupon.invalid' });
  });

  it('rejects another plan', async () => {
    const { admin } = makeAdmin(ROW);
    expect(await findUsableCoupon(admin, 'X', 'pro', 42, NOW)).toEqual({ error: 'coupon.wrongPlan' });
  });

  it('allows one use per club, and skips the check in the onboarding', async () => {
    expect(await findUsableCoupon(makeAdmin(ROW, 1).admin, 'X', 'advance', 42, NOW)).toEqual({ error: 'coupon.alreadyUsed' });
    expect(await findUsableCoupon(makeAdmin(ROW, 1).admin, 'X', 'advance', null, NOW)).toHaveProperty('coupon');
  });

  it('defaults now to the current date', async () => {
    const { admin } = makeAdmin({ ...ROW, starts_on: '2000-01-01', ends_on: '2999-01-01' });
    expect(await findUsableCoupon(admin, 'X', 'advance', null)).toHaveProperty('coupon');
  });
});

describe('couponIdFromExternalRef', () => {
  it.each([
    ['u1|advance|9', 9],
    ['u1|advance', null],
    ['u1|advance|0', null],
    ['u1|advance|abc', null],
    [undefined, null],
  ])('%p -> %p', (ref, id) => expect(couponIdFromExternalRef(ref)).toBe(id));
});

describe('couponAmount', () => {
  it('rounds the discount and leaves 0/none/100% at the base price', () => {
    expect(couponAmount(12499, 20)).toBe(9999);
    expect(couponAmount(12499, 0)).toBe(12499);
    expect(couponAmount(12499, null)).toBe(12499);
    expect(couponAmount(12499, 100)).toBe(12499);
  });
});

describe('addMonths', () => {
  it('recorta al último día del mes destino y respeta el día común', () => {
    expect(addMonths(new Date(2027, 0, 31), 1)).toEqual(new Date(2027, 1, 28));
    expect(addMonths(new Date(2027, 0, 15, 10), 3)).toEqual(new Date(2027, 3, 15, 10));
  });
});
