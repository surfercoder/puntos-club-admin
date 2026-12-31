jest.mock('@/lib/env', () => ({
  env: {
    NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-anon-key',
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: 'test-maps-key',
  },
}));

import { POST } from '@/app/api/mercadopago/create-subscription/route';

const mockFindCoupon = jest.fn();
jest.mock('@/lib/mercadopago/coupon', () => ({
  couponEndsAt: jest.requireActual('@/lib/mercadopago/coupon').couponEndsAt,
  findUsableCoupon: (...args: unknown[]) => mockFindCoupon(...args),
}));

const mockGetUser = jest.fn();
const mockCreate = jest.fn();

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({
    auth: { getUser: mockGetUser },
  })),
}));

jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: jest.fn(() => ({
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: null }),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
    })),
  })),
}));

jest.mock('@/lib/mercadopago/client', () => ({
  getMercadoPagoClient: jest.fn(() => ({})),
  PLAN_CONFIG: {
    advance: { name: 'Advance', amount: 100, currency: 'ARS', mpPlanIdEnvVar: 'MP_PLAN_ADVANCE' },
    pro: { name: 'Pro', amount: 200, currency: 'ARS', mpPlanIdEnvVar: 'MP_PLAN_PRO' },
  },
}));

jest.mock('mercadopago/dist/clients/preApproval', () => ({
  PreApproval: jest.fn().mockImplementation(() => ({
    create: mockCreate,
  })),
}));

describe('MercadoPago Create Subscription Route', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv, NEXT_PUBLIC_SITE_URL: 'https://www.puntosclub.com.ar' };
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1', email: 'test@test.com' } }, error: null });
    mockCreate.mockResolvedValue({ init_point: 'https://mp.com/checkout', id: 'pa_123' });
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('exports a POST handler', () => {
    expect(typeof POST).toBe('function');
  });

  it('returns 401 when not authenticated', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'Not auth' } });

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(401);
  });

  it('returns 400 for invalid plan', async () => {
    const request = {
      json: () => Promise.resolve({ planId: 'invalid' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe('subscription.invalidPlan');
  });

  it('returns 400 when planId is missing', async () => {
    const request = {
      json: () => Promise.resolve({}),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('creates subscription successfully for advance plan', async () => {
    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data.initPoint).toBe('https://mp.com/checkout');
    expect(data.preapprovalId).toBe('pa_123');
  });

  it('falls back to the authenticated user email as payer_email when none is provided', async () => {
    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(200);
    const calledBody = mockCreate.mock.calls[0][0].body;
    expect(calledBody.payer_email).toBe('test@test.com');
  });

  it('uses the payerEmail from the request body when provided (different from registration email)', async () => {
    const request = {
      json: () => Promise.resolve({ planId: 'advance', payerEmail: 'Treasury@Company.com' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(200);
    const calledBody = mockCreate.mock.calls[0][0].body;
    // normalized to lowercase + trimmed
    expect(calledBody.payer_email).toBe('treasury@company.com');
  });

  it('returns 400 when payerEmail is provided but invalid', async () => {
    const request = {
      json: () => Promise.resolve({ planId: 'advance', payerEmail: 'not-an-email' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe('subscription.invalidPayerEmail');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('lets each checkout use a different payer email (owner is never locked to one account)', async () => {
    // Onboarding pays with one account…
    await POST({
      json: () => Promise.resolve({ planId: 'advance', payerEmail: 'onboarding@company.com' }),
      headers: { get: () => null },
    } as any);
    expect(mockCreate.mock.calls[0][0].body.payer_email).toBe('onboarding@company.com');

    // …and a later upgrade can pay with a completely different one.
    await POST({
      json: () => Promise.resolve({ planId: 'pro', payerEmail: 'treasury@company.com' }),
      headers: { get: () => null },
    } as any);
    expect(mockCreate.mock.calls[1][0].body.payer_email).toBe('treasury@company.com');
  });

  it('creates subscription successfully for pro plan', async () => {
    const request = {
      json: () => Promise.resolve({ planId: 'pro' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    const data = await response.json();
    expect(data.initPoint).toBe('https://mp.com/checkout');
  });

  it('uses custom backUrl when provided', async () => {
    const request = {
      json: () => Promise.resolve({ planId: 'advance', backUrl: '/settings/billing' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(200);
    // Verify create was called with back_url containing the custom path
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          back_url: expect.stringContaining('/settings/billing'),
        }),
      })
    );
  });

  it('uses default site URL when NEXT_PUBLIC_SITE_URL is not set', async () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          back_url: expect.stringContaining('www.puntosclub.com.ar'),
        }),
      })
    );
  });

  it('returns 500 when NEXT_PUBLIC_SITE_URL produces invalid URL', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'not-a-url';

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data.error).toContain('back_url');
  });

  it('returns 500 when MP create fails', async () => {
    mockCreate.mockRejectedValueOnce(new Error('MP service error'));

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data.error).toContain('MP service error');
  });

  it('handles MP error with cause array', async () => {
    mockCreate.mockRejectedValueOnce({ cause: [{ message: 'bad back_url' }] });

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    const data = await response.json();
    expect(response.status).toBe(500);
    expect(data.error).toContain('back_url');
  });

  it('handles MP error with message property (non-Error)', async () => {
    mockCreate.mockRejectedValueOnce({ message: 'Some MP error' });

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    const data = await response.json();
    expect(response.status).toBe(500);
    expect(data.error).toBe('Some MP error');
  });

  it('handles MP error with error property', async () => {
    mockCreate.mockRejectedValueOnce({ error: 'Some error string' });

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    const data = await response.json();
    expect(response.status).toBe(500);
    expect(data.error).toBe('Some error string');
  });

  it('handles MP error with unknown shape', async () => {
    mockCreate.mockRejectedValueOnce({});

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    const data = await response.json();
    expect(response.status).toBe(500);
    expect(data.error).toBe('Error inesperado');
  });

  it('handles cause array with no message property', async () => {
    mockCreate.mockRejectedValueOnce({ cause: [42] });

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    const data = await response.json();
    expect(response.status).toBe(500);
    expect(data.error).toBe('42');
  });

  it('upserts subscription to DB when appUser has organization_id', async () => {
    // Need to override the admin client mock so maybeSingle returns an org
    const mockUpsert = jest.fn().mockResolvedValue({ data: null, error: null });
    const mockMaybeSingle = jest.fn().mockResolvedValue({ data: { organization_id: 42 } });
    const { createAdminClient } = require('@/lib/supabase/admin');
    createAdminClient.mockReturnValue({
      from: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: mockMaybeSingle,
        upsert: mockUpsert,
      })),
    });

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data.initPoint).toBe('https://mp.com/checkout');
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        organization_id: 42,
        mp_preapproval_id: 'pa_123',
        status: 'pending',
      }),
      { onConflict: 'mp_preapproval_id' }
    );
  });

  it('returns 400 when no payer email is provided and the user has no email', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: 'u1', email: undefined } }, error: null });

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe('subscription.payerEmailRequired');
  });

  it('appends ngrok hint when error mentions back_url', async () => {
    mockCreate.mockRejectedValueOnce(new Error('Invalid back_url parameter'));

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;
    const response = await POST(request);
    const data = await response.json();
    expect(response.status).toBe(500);
    expect(data.error).toContain('ngrok');
  });

  describe('promo pricing', () => {
    function mockOrg(organization: unknown) {
      const mockUpsert = jest.fn().mockResolvedValue({ data: null, error: null });
      const { createAdminClient } = require('@/lib/supabase/admin');
      createAdminClient.mockReturnValueOnce({
        from: jest.fn(() => ({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          maybeSingle: jest.fn().mockResolvedValue({ data: { organization_id: 42, organization } }),
          upsert: mockUpsert,
        })),
      });
      return mockUpsert;
    }

    const request = {
      json: () => Promise.resolve({ planId: 'advance' }),
      headers: { get: () => null },
    } as any;

    it('charges the 50% price to an org that never paid', async () => {
      const mockUpsert = mockOrg({ promo_ends_at: null });
      await POST(request);
      expect(mockCreate.mock.calls[0][0].body.auto_recurring.transaction_amount).toBe(12499);
      expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({ amount: 12499 }), expect.anything());
    });

    it('charges the list price once the org promo expired', async () => {
      const mockUpsert = mockOrg({ promo_ends_at: '2020-01-01T00:00:00Z' });
      await POST(request);
      expect(mockCreate.mock.calls[0][0].body.auto_recurring.transaction_amount).toBe(24999);
      expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({ amount: 24999 }), expect.anything());
    });

    it('reads promo_ends_at when the join comes back as an array', async () => {
      mockOrg([{ promo_ends_at: '2020-01-01T00:00:00Z' }]);
      await POST(request);
      expect(mockCreate.mock.calls[0][0].body.auto_recurring.transaction_amount).toBe(24999);
    });

    it('keeps the promo when the joined array is empty', async () => {
      mockOrg([]);
      await POST(request);
      expect(mockCreate.mock.calls[0][0].body.auto_recurring.transaction_amount).toBe(12499);
    });
  });

  describe('coupons', () => {
    const withCoupon = (couponCode: string) => ({
      json: () => Promise.resolve({ planId: 'advance', couponCode }),
      headers: { get: () => null },
    }) as any;

    it('ignores a blank coupon code', async () => {
      const response = await POST(withCoupon('  '));
      expect(response.status).toBe(200);
      expect(mockFindCoupon).not.toHaveBeenCalled();
    });

    it('rejects a coupon that is not usable, with no checkout', async () => {
      mockFindCoupon.mockResolvedValueOnce({ error: 'coupon.invalid' });
      const response = await POST(withCoupon('nope'));
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe('coupon.invalid');
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('discounts the charge and tags the external_reference with the coupon id', async () => {
      mockFindCoupon.mockResolvedValueOnce({ coupon: { id: 9, code: 'P27', percent_off: 20, ends_on: '2099-03-31' } });
      await POST(withCoupon('p27'));
      expect(mockFindCoupon).toHaveBeenCalledWith(expect.anything(), 'p27', 'advance', 42);
      const body = mockCreate.mock.calls[0][0].body;
      expect(body.auto_recurring.transaction_amount).toBe(9999);
      expect(body.external_reference).toBe('u1|advance|9');
    });

    it('100% keeps the price and pushes the first charge past the coupon end date', async () => {
      mockFindCoupon.mockResolvedValueOnce({ coupon: { id: 9, code: 'FREE', percent_off: 100, ends_on: '2099-03-31' } });
      await POST(withCoupon('FREE'));
      const { auto_recurring } = mockCreate.mock.calls[0][0].body;
      expect(auto_recurring.transaction_amount).toBe(12499);
      expect(new Date(auto_recurring.start_date)).toEqual(new Date('2099-04-01T03:00:00Z'));
    });

    it('100% on its last day still starts in the future, never in the past', async () => {
      mockFindCoupon.mockResolvedValueOnce({ coupon: { id: 9, code: 'FREE', percent_off: 100, ends_on: '2000-01-01' } });
      await POST(withCoupon('FREE'));
      const { auto_recurring } = mockCreate.mock.calls[0][0].body;
      expect(new Date(auto_recurring.start_date).getTime()).toBeGreaterThan(Date.now());
    });
  });
});
