const mockUpdate = jest.fn();
jest.mock('mercadopago/dist/clients/preApproval', () => ({
  PreApproval: jest.fn(() => ({ update: mockUpdate })),
}));
jest.mock('@/lib/mercadopago/client', () => ({ getMercadoPagoClient: jest.fn(() => ({})) }));
const mockChangeOrgPlan = jest.fn();
jest.mock('@/lib/platform-alerts', () => ({ changeOrgPlan: (...a: unknown[]) => mockChangeOrgPlan(...a) }));

import { activateSubscription } from '@/lib/mercadopago/activate-subscription';

function makeAdmin(
  others: { id: number; mp_preapproval_id: string }[] | null,
  coupon: { discount_months: number } | null = null
) {
  const updates: { table: string; payload: unknown; id: unknown; is?: [string, unknown] }[] = [];
  const admin = {
    from: jest.fn((table: string) => ({
      update: (payload: unknown) => ({
        eq: (_col: string, id: unknown) => {
          const entry: (typeof updates)[number] = { table, payload, id };
          updates.push(entry);
          return Object.assign(Promise.resolve({}), {
            is: (col: string, value: unknown) => {
              entry.is = [col, value];
              return Promise.resolve({});
            },
          });
        },
      }),
      select: () => ({
        eq: () => ({
          neq: () => ({ neq: () => Promise.resolve({ data: others }) }),
          maybeSingle: () => Promise.resolve({ data: coupon }),
        }),
      }),
    })),
  };
  return { admin: admin as never, updates };
}

describe('activateSubscription', () => {
  beforeEach(() => jest.clearAllMocks());

  it('sets the org plan, then cancels the other live preapprovals in MP and in the DB', async () => {
    mockUpdate.mockResolvedValue({});
    const { admin, updates } = makeAdmin([{ id: 9, mp_preapproval_id: 'old_pro' }]);

    await activateSubscription(admin, { organizationId: 3, plan: 'advance', preapprovalId: 'new_adv' });

    expect(mockChangeOrgPlan).toHaveBeenCalledWith(admin, 3, 'advance');
    expect(mockUpdate).toHaveBeenCalledWith({ id: 'old_pro', body: { status: 'cancelled' } });
    expect(updates[1]).toEqual({
      table: 'subscription',
      payload: expect.objectContaining({ status: 'cancelled' }),
      id: 9,
    });
  });

  it('leaves the row live when MP refuses the cancellation', async () => {
    mockUpdate.mockRejectedValue(new Error('MP down'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { admin, updates } = makeAdmin([{ id: 9, mp_preapproval_id: 'old_pro' }]);

    await activateSubscription(admin, { organizationId: 3, plan: 'advance', preapprovalId: 'new_adv' });

    expect(updates).toHaveLength(1); // only the promo
  });

  it('handles an org with no other preapprovals', async () => {
    const { admin, updates } = makeAdmin(null);

    await activateSubscription(admin, { organizationId: 3, plan: 'pro', preapprovalId: 'p' });

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(updates).toHaveLength(1);
  });

  it('starts the 12-month promo only when the org has none yet', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-19T12:00:00Z'));
    const { admin, updates } = makeAdmin(null);

    await activateSubscription(admin, { organizationId: 3, plan: 'pro', preapprovalId: 'p' });
    jest.useRealTimers();

    expect(updates[0]).toEqual({
      table: 'organization',
      payload: { promo_ends_at: '2027-10-19T12:00:00.000Z' },
      id: 3,
      is: ['promo_ends_at', null],
    });
  });

  describe('coupons', () => {
    it('stamps the coupon, its end date and the MP amount on the authorized preapproval', async () => {
      const { admin, updates } = makeAdmin([], { discount_months: 3 });

      await activateSubscription(admin, {
        organizationId: 3, plan: 'advance', preapprovalId: 'pa', externalReference: 'u1|advance|9', amount: 9999,
      });

      const stamp = updates.find((u) => u.table === 'subscription');
      expect(stamp).toEqual({
        table: 'subscription',
        payload: { coupon_id: 9, coupon_ends_at: expect.any(String), amount: 9999 },
        id: 'pa',
        is: ['coupon_id', null],
      });
      const months = (new Date((stamp!.payload as { coupon_ends_at: string }).coupon_ends_at).getTime() - Date.now()) / (30 * 864e5);
      expect(months).toBeGreaterThan(2.8);
    });

    it('keeps the stored amount when MP sent none', async () => {
      const { admin, updates } = makeAdmin([], { discount_months: 1 });
      await activateSubscription(admin, { organizationId: 3, plan: 'advance', preapprovalId: 'pa', externalReference: 'u1|advance|9' });
      expect(updates.find((u) => u.table === 'subscription')?.payload).not.toHaveProperty('amount');
    });

    it('does nothing for a deleted coupon or a reference without one', async () => {
      for (const externalReference of ['u1|advance|9', 'u1|advance', 'u1|advance|x']) {
        const { admin, updates } = makeAdmin([], null);
        await activateSubscription(admin, { organizationId: 3, plan: 'advance', preapprovalId: 'pa', externalReference });
        expect(updates.find((u) => u.table === 'subscription')).toBeUndefined();
      }
    });
  });
});
