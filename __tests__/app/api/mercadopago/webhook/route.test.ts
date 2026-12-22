import { POST } from '@/app/api/mercadopago/webhook/route';

const mockGet = jest.fn();
const mockMaybeSingle = jest.fn();
const mockUpdateEq = jest.fn().mockResolvedValue({});
const mockUpsert = jest.fn().mockResolvedValue({});
const mockAuthorizedCount = jest.fn(() => 0);
const mockActivate = jest.fn().mockResolvedValue(undefined);
const updatesByTable: Record<string, unknown[]> = {};

const mockChangeOrgPlan = jest.fn().mockResolvedValue(undefined);
const mockAlert = jest.fn().mockResolvedValue(undefined);
jest.mock('@/lib/platform-alerts', () => ({
  changeOrgPlan: (...args: unknown[]) => mockChangeOrgPlan(...args),
  sendPlatformAlert: (...args: unknown[]) => mockAlert(...args),
}));

jest.mock('@/lib/mercadopago/activate-subscription', () => ({
  activateSubscription: (...args: unknown[]) => mockActivate(...args),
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
    get: mockGet,
  })),
}));

const mockInvoiceGet = jest.fn();
jest.mock('mercadopago/dist/clients/invoice', () => ({
  Invoice: jest.fn().mockImplementation(() => ({ get: mockInvoiceGet })),
}));

jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: jest.fn(() => ({
    from: jest.fn((table: string) => ({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          maybeSingle: mockMaybeSingle,
          eq: jest.fn(() =>
            Object.assign(Promise.resolve({ count: mockAuthorizedCount() }), {
              maybeSingle: mockMaybeSingle,
            })
          ),
        })),
      })),
      update: jest.fn((payload: unknown) => {
        if (!updatesByTable[table]) updatesByTable[table] = [];
        updatesByTable[table].push(payload);
        return { eq: mockUpdateEq };
      }),
      upsert: mockUpsert,
    })),
  })),
}));

function makeRequest(body: any, headers: Record<string, string> = {}) {
  return {
    headers: {
      get: (name: string) => headers[name] ?? null,
    },
    json: () => Promise.resolve(body),
  } as any;
}

describe('MercadoPago Webhook Route', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    for (const key of Object.keys(updatesByTable)) delete updatesByTable[key];
    mockGet.mockResolvedValue({
      status: 'authorized',
      external_reference: 'u1|advance',
      payer_email: 'test@test.com',
    });
    mockMaybeSingle.mockResolvedValue({ data: null });
    mockAuthorizedCount.mockReturnValue(0);
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('exports a POST handler', () => {
    expect(typeof POST).toBe('function');
  });

  it('returns received:true for events without data id', async () => {
    const response = await POST(makeRequest({ type: 'test', data: {} }));
    const data = await response.json();
    expect(data.received).toBe(true);
  });

  it('returns received:true for non-subscription events', async () => {
    const response = await POST(makeRequest({ type: 'payment', data: { id: '123' } }));
    const data = await response.json();
    expect(data.received).toBe(true);
  });

  it('processes subscription_preapproval event with existing authorized subscription', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 1, plan: 'advance' },
    });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_123' } }));
    const data = await response.json();
    expect(data.received).toBe(true);
    expect(response.status).toBe(200);
  });

  it('handles cancelled subscription - reverts org to trial', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'cancelled',
      external_reference: 'u1|advance',
      payer_email: 'test@test.com',
    });
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 1, plan: 'advance' },
    });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_123' } }));
    expect(response.status).toBe(200);
  });

  it('cancelled webhook writes plan=trial onto the organization table', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'cancelled',
      external_reference: 'u1|pro',
      payer_email: 'test@test.com',
    });
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 42, plan: 'pro' },
    });

    const response = await POST(
      makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_pro' } })
    );
    expect(response.status).toBe(200);

    expect(updatesByTable.subscription).toEqual([
      expect.objectContaining({ status: 'cancelled' }),
    ]);
    expect(mockChangeOrgPlan).toHaveBeenCalledWith(expect.anything(), 42, 'trial');
  });

  it('cancelled webhook keeps the org plan when another subscription is still authorized', async () => {
    // e.g. the old Pro preapproval we cancel after the owner authorized Advance
    mockGet.mockResolvedValueOnce({ status: 'cancelled', external_reference: 'u1|pro' });
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: 1, organization_id: 42, plan: 'pro' } });
    mockAuthorizedCount.mockReturnValueOnce(1);

    await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_old' } }));

    expect(mockChangeOrgPlan).not.toHaveBeenCalled();
  });

  it('authorized webhook writes the resolved plan onto the organization table', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: 'u1|advance',
      payer_email: 'test@test.com',
    });
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 7, plan: 'advance' },
    });

    await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_aut' } }));

    expect(mockActivate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      organizationId: 7,
      plan: 'advance',
      preapprovalId: 'pa_aut',
      externalReference: 'u1|advance',
    }));
  });

  it('repeated authorized webhook (monthly payment) does NOT re-activate the subscription', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 7, plan: 'pro', status: 'authorized' },
    });

    await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_old' } }));

    expect(mockActivate).not.toHaveBeenCalled();
  });

  it('paused webhook updates the subscription row but does NOT revert the org plan', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'paused',
      external_reference: 'u1|pro',
      payer_email: 'test@test.com',
    });
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 99, plan: 'pro' },
    });

    await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_pau' } }));

    expect(updatesByTable.subscription).toEqual([
      expect.objectContaining({ status: 'paused' }),
    ]);
    expect(mockChangeOrgPlan).not.toHaveBeenCalled();
  });

  it('paused webhook alerts the partners once (bloqueo por deuda)', async () => {
    mockGet.mockResolvedValueOnce({ status: 'paused', external_reference: 'u1|pro', payer_email: 'p@x.com' });
    mockMaybeSingle
      .mockResolvedValueOnce({ data: { id: 1, organization_id: 99, plan: 'pro', status: 'authorized' } })
      .mockResolvedValueOnce({ data: { name: 'Club Uno' } });

    await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_pau' } }));

    expect(mockAlert).toHaveBeenCalledTimes(1);
    expect(mockAlert.mock.calls[0][0]).toBe('Pago rechazado: Club Uno');
    expect(mockAlert.mock.calls[0][3]).toContain('p@x.com');
  });

  it('paused alert falls back to the org id and a dash when name and payer are missing', async () => {
    mockGet.mockResolvedValueOnce({ status: 'paused', external_reference: 'u1|pro', payer_email: null });
    mockMaybeSingle
      .mockResolvedValueOnce({ data: { id: 1, organization_id: 99, plan: 'pro', status: 'authorized' } })
      .mockResolvedValueOnce({ data: null });

    await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_pau' } }));

    expect(mockAlert.mock.calls[0][0]).toBe('Pago rechazado: #99');
    expect(mockAlert.mock.calls[0][3]).toContain('—');
  });

  it('a paused subscription that was already paused does not alert again', async () => {
    mockGet.mockResolvedValueOnce({ status: 'paused', external_reference: 'u1|pro' });
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: 1, organization_id: 99, plan: 'pro', status: 'paused' } });

    await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_pau' } }));

    expect(mockAlert).not.toHaveBeenCalled();
  });

  it('handles paused status on existing subscription', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'paused',
      external_reference: 'u1|pro',
      payer_email: 'test@test.com',
    });
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 1, plan: 'pro' },
    });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_123' } }));
    expect(response.status).toBe(200);
  });

  it('handles pending status on existing subscription', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'pending',
      external_reference: 'u1|advance',
      payer_email: 'test@test.com',
    });
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 1, plan: 'advance' },
    });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_123' } }));
    expect(response.status).toBe(200);
  });

  it.each([
    ['rejected', expect.any(String)],
    ['approved', null],
  ])('payment %s sets payment_failed_at on the preapproval', async (status, expected) => {
    mockInvoiceGet.mockResolvedValueOnce({ preapproval_id: 'pre_1', payment: { status } });

    const response = await POST(makeRequest({ type: 'subscription_authorized_payment', data: { id: 'inv_1' } }));

    expect(response.status).toBe(200);
    expect(mockInvoiceGet).toHaveBeenCalledWith({ id: 'inv_1' });
    expect(updatesByTable.subscription).toEqual([{ payment_failed_at: expected }]);
    expect(mockUpdateEq).toHaveBeenCalledWith('mp_preapproval_id', 'pre_1');
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('ignores a pending payment', async () => {
    mockInvoiceGet.mockResolvedValueOnce({ preapproval_id: 'pre_1', payment: { status: 'pending' } });

    const response = await POST(makeRequest({ type: 'subscription_authorized_payment', data: { id: 'inv_1' } }));

    expect(response.status).toBe(200);
    expect(updatesByTable.subscription).toBeUndefined();
  });

  it('creates new subscription when not in DB - webhook arrives before onboarding', async () => {
    // subscription not found
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    // appUser lookup
    mockMaybeSingle.mockResolvedValueOnce({ data: { organization_id: 1 } });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_new' } }));
    const data = await response.json();
    expect(data.received).toBe(true);
  });

  it('creates new subscription with authorized status and updates org plan', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: 'u1|pro',
      payer_email: 'test@test.com',
    });
    // subscription not found
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    // appUser lookup
    mockMaybeSingle.mockResolvedValueOnce({ data: { organization_id: 1 } });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_new' } }));
    expect(response.status).toBe(200);
  });

  it('hands the coupon reference and the MP amount to the activation', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: 'u1|advance|9',
      auto_recurring: { transaction_amount: 9999 },
    });
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: 1, organization_id: 7, plan: 'advance' } });
    await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_c' } }));
    expect(mockActivate).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({
      externalReference: 'u1|advance|9', amount: 9999,
    }));

    // Sin fila todavía (llegó antes que el onboarding)
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: 'u1|advance|9',
      auto_recurring: { transaction_amount: 9999 },
    });
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: { organization_id: 1 } });
    await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_d' } }));
    expect(mockActivate).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({
      organizationId: 1, externalReference: 'u1|advance|9', amount: 9999,
    }));
  });

  it('stores the amount MP is actually charging for a new subscription, not the promo price', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'pending',
      external_reference: 'u1|advance',
      payer_email: 'test@test.com',
      auto_recurring: { transaction_amount: 24999 },
    });
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: { organization_id: 1 } });

    await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_new' } }));
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 24999 }),
      { onConflict: 'mp_preapproval_id' },
    );
  });

  it('handles new subscription when appUser not found', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: 'u1|advance',
      payer_email: 'test@test.com',
    });
    // subscription not found
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    // appUser not found
    mockMaybeSingle.mockResolvedValueOnce({ data: null });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_new' } }));
    expect(response.status).toBe(200);
  });

  it('handles external_reference without pipe separator', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: 'user-id-only',
      payer_email: 'test@test.com',
    });
    // subscription not found
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    // appUser lookup with full external_reference as auth_user_id
    mockMaybeSingle.mockResolvedValueOnce({ data: { organization_id: 2 } });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_new' } }));
    expect(response.status).toBe(200);
  });

  it('handles subscription with no external_reference', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: undefined,
      payer_email: 'test@test.com',
    });
    // subscription not found
    mockMaybeSingle.mockResolvedValueOnce({ data: null });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_new' } }));
    expect(response.status).toBe(200);
  });

  it('resolves plan from MP plan ID when no external_reference plan part', async () => {
    process.env.MP_PLAN_ADVANCE = 'mp-plan-id-advance';
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: 'u1',
      preapproval_plan_id: 'mp-plan-id-advance',
      payer_email: 'test@test.com',
    });
    // subscription not found
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    // appUser lookup
    mockMaybeSingle.mockResolvedValueOnce({ data: { organization_id: 1 } });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_new' } }));
    expect(response.status).toBe(200);
  });

  it('defaults to advance plan when plan cannot be resolved', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'pending',
      external_reference: 'u1|unknown-plan',
      payer_email: 'test@test.com',
    });
    // subscription not found
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    // appUser lookup
    mockMaybeSingle.mockResolvedValueOnce({ data: { organization_id: 1 } });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_new' } }));
    expect(response.status).toBe(200);
  });

  it('handles unknown MP status by mapping to pending', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'some_unknown_status',
      external_reference: 'u1|advance',
      payer_email: 'test@test.com',
    });
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 1, plan: 'advance' },
    });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_123' } }));
    expect(response.status).toBe(200);
  });

  it('processes webhook with x-signature and x-request-id headers', async () => {
    process.env.MP_WEBHOOK_SECRET = 'test-secret';
    mockMaybeSingle.mockResolvedValueOnce({ data: null });

    const response = await POST(makeRequest(
      { type: 'subscription_preapproval', data: { id: 'pa_123' } },
      { 'x-signature': 'ts=123,v1=abc', 'x-request-id': 'req-123' }
    ));
    expect(response.status).toBe(200);
  });

  it('returns 401 when signature verification fails (invalid signature)', async () => {
    process.env.MP_WEBHOOK_SECRET = 'test-secret';

    // Create a request with nextUrl.searchParams so the HMAC code path runs fully
    const url = new URL('http://localhost:3000/api/mercadopago/webhook?data.id=pa_123');
    const request = {
      headers: {
        get: (name: string) => {
          if (name === 'x-signature') return 'ts=12345,v1=invalid_hash';
          if (name === 'x-request-id') return 'req-456';
          return null;
        },
      },
      nextUrl: url,
      json: () => Promise.resolve({ type: 'subscription_preapproval', data: { id: 'pa_123' } }),
    } as any;

    const response = await POST(request);
    expect(response.status).toBe(401);
    const data = await response.json();
    expect(data.error).toBe('subscription.invalidSignature');
  });

  it('always returns 200 even on error', async () => {
    mockGet.mockRejectedValueOnce(new Error('MP API down'));

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_123' } }));
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data.received).toBe(true);
  });

  it('handles body without type field', async () => {
    const response = await POST(makeRequest({ data: { id: '123' } }));
    const data = await response.json();
    expect(data.received).toBe(true);
  });

  it('uses planFromMpPlanId when parsedPlan is undefined (plan from env match)', async () => {
    process.env.MP_PLAN_PRO = 'mp-plan-pro-id';
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: 'u1|notaplan',  // planPart = 'notaplan' which is not advance/pro => parsedPlan = undefined
      preapproval_plan_id: 'mp-plan-pro-id', // matches PLAN_CONFIG.pro via env var
      payer_email: 'test@test.com',
    });
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 1, plan: 'pro' },
    });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_123' } }));
    expect(response.status).toBe(200);
  });

  it('falls back to id param when data.id is not present in signature verification', async () => {
    process.env.MP_WEBHOOK_SECRET = 'test-secret';

    const url = new URL('http://localhost:3000/api/mercadopago/webhook?id=pa_456');
    const request = {
      headers: {
        get: (name: string) => {
          if (name === 'x-signature') return 'ts=12345,v1=invalid_hash';
          if (name === 'x-request-id') return 'req-789';
          return null;
        },
      },
      nextUrl: url,
      json: () => Promise.resolve({ type: 'subscription_preapproval', data: { id: 'pa_456' } }),
    } as any;

    const response = await POST(request);
    // Will fail HMAC check but exercises the id fallback branch
    expect(response.status).toBe(401);
  });

  it('handles null payer_email (falls back to empty string)', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: 'u1|advance',
      payer_email: null,
    });
    // subscription not found
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    // appUser lookup
    mockMaybeSingle.mockResolvedValueOnce({ data: { organization_id: 1 } });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_new' } }));
    expect(response.status).toBe(200);
  });

  it('skips payer_email update on existing subscription when payer_email is null', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'authorized',
      external_reference: 'u1|advance',
      payer_email: null,
    });
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: 1, organization_id: 1, plan: 'advance' },
    });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_123' } }));
    expect(response.status).toBe(200);
  });

  it('handles new subscription with pending status (no org update)', async () => {
    mockGet.mockResolvedValueOnce({
      status: 'pending',
      external_reference: 'u1|advance',
      payer_email: 'test@test.com',
    });
    // subscription not found
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    // appUser lookup
    mockMaybeSingle.mockResolvedValueOnce({ data: { organization_id: 1 } });

    const response = await POST(makeRequest({ type: 'subscription_preapproval', data: { id: 'pa_new' } }));
    expect(response.status).toBe(200);
  });
});
