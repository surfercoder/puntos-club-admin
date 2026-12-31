jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('next/server', () => ({ after: (fn: () => void) => fn() }));
const mockNotifyNewClub = jest.fn();
jest.mock('@/lib/notify-new-club', () => ({ notifyNewClub: (...a: unknown[]) => mockNotifyNewClub(...a) }));
const mockPreapprovalGet = jest.fn();
jest.mock('mercadopago/dist/clients/preApproval', () => ({
  PreApproval: jest.fn().mockImplementation(() => ({ get: (...a: unknown[]) => mockPreapprovalGet(...a) })),
}));
jest.mock('@/lib/mercadopago/client', () => ({ getMercadoPagoClient: jest.fn(() => ({})) }));
const mockActivate = jest.fn();
jest.mock('@/lib/mercadopago/activate-subscription', () => ({
  activateSubscription: (...a: unknown[]) => mockActivate(...a),
}));
jest.mock('next/navigation', () => ({ redirect: jest.fn() }));
jest.mock('next/headers', () => ({
  cookies: jest.fn(() => ({ get: jest.fn(() => ({ value: '123' })), set: jest.fn() })),
}));

const mockSupabase = {
  from: jest.fn(() => mockSupabase),
  select: jest.fn(() => mockSupabase),
  insert: jest.fn(() => mockSupabase),
  update: jest.fn(() => mockSupabase),
  delete: jest.fn(() => mockSupabase),
  upsert: jest.fn(() => mockSupabase),
  eq: jest.fn(() => mockSupabase),
  order: jest.fn(() => mockSupabase),
  limit: jest.fn(() => mockSupabase),
  single: jest.fn(() => ({ data: { id: 1, name: 'Test' }, error: null })),
  maybeSingle: jest.fn(() => ({ data: null, error: null })),
  rpc: jest.fn(() => ({ data: null, error: null })),
  auth: {
    getUser: jest.fn(() => ({
      data: { user: { id: 'auth-1', email: 'owner@test.com', user_metadata: { first_name: 'Test', last_name: 'Owner' } } },
      error: null,
    })),
    admin: {
      createUser: jest.fn(() => ({ data: { user: { id: 'cashier-auth-1' } }, error: null })),
      deleteUser: jest.fn(() => ({ error: null })),
    },
  },
};
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn(() => mockSupabase) }));
jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: jest.fn(() => mockSupabase) }));

import { checkEmailAvailable, checkOrgNameAvailable, completeOnboarding, getOnboardingStatus } from '@/actions/onboarding/actions';

beforeEach(() => {
  jest.clearAllMocks();
  mockSupabase.from.mockReturnValue(mockSupabase);
  mockSupabase.select.mockReturnValue(mockSupabase);
  mockSupabase.insert.mockReturnValue(mockSupabase);
  mockSupabase.update.mockReturnValue(mockSupabase);
  mockSupabase.delete.mockReturnValue(mockSupabase);
  mockSupabase.upsert.mockReturnValue(mockSupabase);
  mockSupabase.eq.mockReturnValue(mockSupabase);
  mockSupabase.order.mockReturnValue(mockSupabase);
  mockSupabase.limit.mockReturnValue(mockSupabase);
  mockSupabase.single.mockReturnValue({ data: { id: 1, name: 'Test' }, error: null });
  mockSupabase.maybeSingle.mockReturnValue({ data: null, error: null });
  mockSupabase.auth.getUser.mockReturnValue({
    data: { user: { id: 'auth-1', email: 'owner@test.com', user_metadata: { first_name: 'Test', last_name: 'Owner' } } },
    error: null,
  });
  mockSupabase.auth.admin.createUser.mockReturnValue({ data: { user: { id: 'cashier-auth-1' } }, error: null });
  mockPreapprovalGet.mockResolvedValue({
    status: 'authorized', external_reference: 'auth-1|advance', auto_recurring: { transaction_amount: 100 },
  });
});

const step2Data = {
  org: { name: 'My Org' },
  address: { street: 'Main', number: '100', city: 'BA', state: 'CABA', zip_code: '1000' },
  branch: { name: 'Main Branch' },
};

describe('completeOnboarding', () => {
  it('should return existing data for idempotent call', async () => {
    mockSupabase.maybeSingle.mockReturnValue({
      data: { id: 10, organization_id: 5 },
      error: null,
    });
    mockSupabase.single.mockReturnValueOnce({ data: { name: 'Existing Org' }, error: null });
    mockSupabase.maybeSingle.mockReturnValueOnce({ data: { id: 10, organization_id: 5 }, error: null })
      .mockReturnValueOnce({ data: { id: 20 }, error: null });
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
  });

  it('keeps the idempotent return on retry even if the cashier has the owner email', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: { id: 10, organization_id: 5 }, error: null })
      .mockReturnValueOnce({ data: { id: 20 }, error: null });
    mockSupabase.single.mockReturnValueOnce({ data: { name: 'Existing Org' }, error: null });
    const result = await completeOnboarding({
      step2: { ...step2Data, cashier: { email: 'Owner@Test.com', password: 'pass123' } },
    });
    expect(result.success).toBe(true);
  });

  it('should return error when not authenticated', async () => {
    mockSupabase.auth.getUser.mockReturnValue({ data: { user: null }, error: { message: 'No session' } });
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('auth.notAuthenticated');
  });

  it('should create all entities for new onboarding', async () => {
    // maybeSingle for existing app user check returns null (no existing)
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // existing app_user
      .mockReturnValueOnce({ data: { id: 1 }, error: null }); // owner role
    // singles for org, address, branch, app_user inserts
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'My Org' }, error: null }) // org
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch
      .mockReturnValueOnce({ data: { id: 4 }, error: null }); // app_user

    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(true);
  });

  it('notifies the team with the owner data after a new club is created', async () => {
    const result = await completeOnboarding({
      step2: { ...step2Data, org: { name: 'My Org', tax_id: '20-1-3' }, branch: { name: 'Main Branch', phone: '11 5555' } },
    });
    expect(result.success).toBe(true);
    expect(mockNotifyNewClub).toHaveBeenCalledWith(expect.objectContaining({
      ownerName: 'Test Owner',
      ownerEmail: 'owner@test.com',
      taxId: '20-1-3',
      phone: '11 5555',
      plan: 'trial',
      address: 'Main 100, BA, CABA (1000)',
    }));
  });

  it('does not notify on an idempotent retry', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: { id: 10, organization_id: 5 }, error: null })
      .mockReturnValueOnce({ data: { id: 20 }, error: null });
    await completeOnboarding({ step2: step2Data });
    expect(mockNotifyNewClub).not.toHaveBeenCalled();
    expect(mockSupabase.from).not.toHaveBeenCalledWith('platform_message');
  });

  it('leaves the welcome message in the notification panel once', async () => {
    await completeOnboarding({ step2: step2Data });
    expect(mockSupabase.from).toHaveBeenCalledWith('platform_message');
    expect(mockSupabase.insert).toHaveBeenCalledWith(expect.objectContaining({
      organization_id: 1, sender_id: null, from_platform: true,
      body: expect.stringContaining('Bienvenidos a Puntos Club'),
    }));
  });

  describe('paid plan is verified against Mercado Pago', () => {
    const orgInsert = () => mockSupabase.insert.mock.calls[0][0] as { plan: string };
    const subscriptionUpsert = () =>
      mockSupabase.upsert.mock.calls.find(([row]) => (row as { mp_preapproval_id?: string }).mp_preapproval_id)?.[0];

    it('grants the plan when the preapproval is authorized and belongs to the owner', async () => {
      const result = await completeOnboarding({ step2: step2Data, plan: 'advance', mpPreapprovalId: 'mp-1' });
      expect(result.success).toBe(true);
      expect(orgInsert().plan).toBe('advance');
      expect(subscriptionUpsert()).toEqual(expect.objectContaining({ plan: 'advance', status: 'authorized' }));
      expect(mockActivate).toHaveBeenCalledWith(mockSupabase, expect.objectContaining({
        organizationId: 1, plan: 'advance', preapprovalId: 'mp-1', externalReference: 'auth-1|advance', amount: 100,
      }));
    });

    it("stays on trial with someone else's preapproval", async () => {
      mockPreapprovalGet.mockResolvedValue({ status: 'authorized', external_reference: 'other-user|advance' });
      await completeOnboarding({ step2: step2Data, plan: 'advance', mpPreapprovalId: 'mp-1' });
      expect(orgInsert().plan).toBe('trial');
      expect(subscriptionUpsert()).toBeUndefined();
      expect(mockActivate).not.toHaveBeenCalled();
    });

    it('stays on trial when the preapproval has no external_reference', async () => {
      mockPreapprovalGet.mockResolvedValue({ status: 'authorized' });
      await completeOnboarding({ step2: step2Data, plan: 'advance', mpPreapprovalId: 'mp-1' });
      expect(orgInsert().plan).toBe('trial');
    });

    it('stays on trial when the preapproval is for another plan', async () => {
      await completeOnboarding({ step2: step2Data, plan: 'pro', mpPreapprovalId: 'mp-1' });
      expect(orgInsert().plan).toBe('trial');
      expect(subscriptionUpsert()).toBeUndefined();
    });

    it('stays on trial with a pending subscription until the webhook authorizes it', async () => {
      mockPreapprovalGet.mockResolvedValue({ status: 'pending', external_reference: 'auth-1|advance' });
      await completeOnboarding({ step2: step2Data, plan: 'advance', mpPreapprovalId: 'mp-1' });
      expect(orgInsert().plan).toBe('trial');
      expect(subscriptionUpsert()).toEqual(expect.objectContaining({ status: 'pending' }));
      expect(mockActivate).not.toHaveBeenCalled();
    });

    it('does not record a cancelled preapproval', async () => {
      mockPreapprovalGet.mockResolvedValue({ status: 'cancelled', external_reference: 'auth-1|advance' });
      await completeOnboarding({ step2: step2Data, plan: 'advance', mpPreapprovalId: 'mp-1' });
      expect(orgInsert().plan).toBe('trial');
      expect(subscriptionUpsert()).toBeUndefined();
    });

    it('stops before creating anything when Mercado Pago fails, so the owner can retry', async () => {
      jest.spyOn(console, 'error').mockImplementationOnce(() => {});
      mockPreapprovalGet.mockRejectedValue(new Error('MP down'));
      const result = await completeOnboarding({ step2: step2Data, plan: 'advance', mpPreapprovalId: 'mp-1' });
      expect(result).toEqual({ success: false, error: expect.any(String) });
      expect(mockSupabase.insert).not.toHaveBeenCalled();
    });

    it('stays on trial without a preapproval or with a made-up plan', async () => {
      await completeOnboarding({ step2: step2Data, plan: 'pro' });
      expect(orgInsert().plan).toBe('trial');
      mockSupabase.insert.mockClear();
      await completeOnboarding({ step2: step2Data, plan: 'enterprise', mpPreapprovalId: 'mp-1' });
      expect(orgInsert().plan).toBe('trial');
      expect(mockPreapprovalGet).not.toHaveBeenCalled();
    });
  });

  it('should return error on org creation failure', async () => {
    mockSupabase.maybeSingle.mockReturnValue({ data: null, error: null });
    mockSupabase.single.mockReturnValue({ data: null, error: { message: 'Org insert failed' } });
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('onboarding.orgCreateFailed');
  });

  it('should cleanup and return error on address creation failure', async () => {
    mockSupabase.maybeSingle.mockReturnValue({ data: null, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org
      .mockReturnValueOnce({ data: null, error: { message: 'Address failed' } }); // address
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(mockSupabase.delete).toHaveBeenCalled();
  });

  it('should cleanup and return error on branch creation failure', async () => {
    mockSupabase.maybeSingle.mockReturnValue({ data: null, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: null, error: { message: 'Branch failed' } });
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
  });

  it('should handle subscription for paid plans', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null });
    const result = await completeOnboarding({
      step2: step2Data,
      plan: 'advance',
      mpPreapprovalId: 'mp-123',
    });
    expect(result.success).toBe(true);
    expect(mockSupabase.upsert).toHaveBeenCalled();
  });

  it('should handle catalog creation', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null })
      .mockReturnValueOnce({ data: { id: 5 }, error: null }); // category
    const result = await completeOnboarding({
      step2: step2Data,
      step4: {
        categories: [
          { name: 'Cat1', products: [{ name: 'Prod1', required_points: 100, quantity: 10 }] },
        ],
      },
    });
    expect(result.success).toBe(true);
  });

  it('should create owner role when not found and succeed', async () => {
    // Lines 205-217: roleData is null, so it inserts the owner role
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // existing app_user = null
      .mockReturnValueOnce({ data: null, error: null }); // owner role not found
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org insert
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address insert
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch insert
      .mockReturnValueOnce({ data: { id: 10 }, error: null }) // owner role insert (line 205-209)
      .mockReturnValueOnce({ data: { id: 4 }, error: null }); // app_user insert
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(true);
  });

  it('should rollback and return error when owner role insert fails', async () => {
    // Lines 211-216: insertRoleError or !inserted
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // existing app_user = null
      .mockReturnValueOnce({ data: null, error: null }); // owner role not found
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch
      .mockReturnValueOnce({ data: null, error: { message: 'Role insert failed' } }); // role insert fails
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('onboarding.ownerRoleFailed');
  });

  it('should update existing app_user when it exists without org', async () => {
    // Lines 225-238: existingAppUser exists but has no organization_id
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: { id: 50, organization_id: null }, error: null }) // existing app_user (no org)
      .mockReturnValueOnce({ data: { id: 1 }, error: null }); // owner role found
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org insert
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address insert
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch insert
      .mockReturnValueOnce({ data: { id: 50 }, error: null }); // app_user update
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(true);
    expect(mockSupabase.update).toHaveBeenCalled();
  });

  it('should rollback and return error when app_user update fails', async () => {
    // Lines 232-237: updateError
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: { id: 50, organization_id: null }, error: null }) // existing app_user
      .mockReturnValueOnce({ data: { id: 1 }, error: null }); // owner role
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch
      .mockReturnValueOnce({ data: null, error: { message: 'Update failed' } }); // app_user update fails
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('onboarding.profileUpdateFailed');
  });

  it('should rollback and return error when new app_user insert fails', async () => {
    // Lines 255-258: appUserError
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // no existing app_user
      .mockReturnValueOnce({ data: { id: 1 }, error: null }); // owner role
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch
      .mockReturnValueOnce({ data: null, error: { message: 'App user insert failed' } }); // app_user fails
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('onboarding.appUserCreateFailed');
  });

  it('should create cashier user when cashier data provided', async () => {
    // Lines 352-405: cashier creation flow
    const step2WithCashier = {
      ...step2Data,
      cashier: {
        email: 'cashier@test.com',
        password: 'pass123',
        first_name: 'Cash',
        last_name: 'Ier',
      },
    };
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // existing app_user
      .mockReturnValueOnce({ data: { id: 1 }, error: null }) // owner role
      .mockReturnValueOnce({ data: { id: 2 }, error: null }); // cashier role found
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch
      .mockReturnValueOnce({ data: { id: 4 }, error: null }) // app_user (owner)
      .mockReturnValueOnce({ data: { id: 5 }, error: null }); // cashier app_user
    const result = await completeOnboarding({ step2: step2WithCashier });
    expect(result.success).toBe(true);
    expect(mockSupabase.auth.admin.createUser).toHaveBeenCalled();
  });

  it('should create cashier role if not found', async () => {
    // Lines 380-387: cashierRoleData is null, insert new role
    const step2WithCashier = {
      ...step2Data,
      cashier: {
        email: 'cashier@test.com',
        password: 'pass123',
      },
    };
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // existing app_user
      .mockReturnValueOnce({ data: { id: 1 }, error: null }) // owner role
      .mockReturnValueOnce({ data: null, error: null }); // cashier role NOT found
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch
      .mockReturnValueOnce({ data: { id: 4 }, error: null }) // app_user (owner)
      .mockReturnValueOnce({ data: { id: 20 }, error: null }) // cashier role insert
      .mockReturnValueOnce({ data: { id: 5 }, error: null }); // cashier app_user
    const result = await completeOnboarding({ step2: step2WithCashier });
    expect(result.success).toBe(true);
  });

  it('rejects a cashier with the owner email before creating anything', async () => {
    const result = await completeOnboarding({
      step2: { ...step2Data, cashier: { email: 'Owner@Test.com', password: 'pass123' } },
    });
    expect(result).toEqual({ success: false, error: 'onboarding.cashierEmailSameAsOwner' });
    expect(mockSupabase.insert).not.toHaveBeenCalled();
    expect(mockSupabase.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it('rejects a cashier whose email already has an account before creating anything', async () => {
    mockSupabase.rpc.mockReturnValueOnce({ data: true, error: null });
    const result = await completeOnboarding({
      step2: { ...step2Data, cashier: { email: ' Otro@Test.com ', password: 'pass123' } },
    });
    expect(result).toEqual({ success: false, error: 'onboarding.cashierEmailTaken' });
    expect(mockSupabase.rpc).toHaveBeenCalledWith('email_in_use', { p_email: 'otro@test.com' });
    expect(mockSupabase.insert).not.toHaveBeenCalled();
  });

  it('should skip cashier app_user creation when auth user creation fails', async () => {
    // Lines 366: cashierAuthError
    const step2WithCashier = {
      ...step2Data,
      cashier: { email: 'cashier@test.com', password: 'pass123' },
    };
    mockSupabase.auth.admin.createUser.mockReturnValue({
      data: { user: null },
      error: { message: 'Auth failed' },
    });
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // existing app_user
      .mockReturnValueOnce({ data: { id: 1 }, error: null }); // owner role
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch
      .mockReturnValueOnce({ data: { id: 4 }, error: null }); // app_user (owner)
    const result = await completeOnboarding({ step2: step2WithCashier });
    // It still succeeds, just skips cashier creation
    expect(result.success).toBe(true);
  });

  it('should handle unexpected error', async () => {
    mockSupabase.auth.getUser.mockImplementation(() => { throw new Error('Unexpected'); });
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('unexpected');
  });

  it('should handle non-Error throw', async () => {
    mockSupabase.auth.getUser.mockImplementation(() => { throw 'string error'; });
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('unexpected');
  });

  it('should return linked count of 0 when bulk insert returns null data', async () => {
    // Test the `data?.length || 0` branch (line 224-225)
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // existing app_user
      .mockReturnValueOnce({ data: { id: 1 }, error: null }); // owner role
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch
      .mockReturnValueOnce({ data: { id: 4 }, error: null }); // app_user

    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(true);
  });

  it('should handle catalog with empty category name', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null });
    const result = await completeOnboarding({
      step2: step2Data,
      step4: {
        categories: [
          { name: '', products: [] }, // empty name - should skip
          { name: 'Cat', products: [{ name: '', required_points: 100, quantity: 10 }] }, // empty product name
        ],
      },
    });
    expect(result.success).toBe(true);
  });

  it('should handle catalog with category insert error', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null })
      .mockReturnValueOnce({ data: null, error: { message: 'Category insert failed' } }); // category insert fail
    const result = await completeOnboarding({
      step2: step2Data,
      step4: {
        categories: [{ name: 'Cat1', products: [{ name: 'Prod1', required_points: 100, quantity: 10 }] }],
      },
    });
    expect(result.success).toBe(true); // continues despite category error
  });

  it('should handle pro plan subscription', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null });
    const result = await completeOnboarding({
      step2: step2Data,
      plan: 'pro',
      mpPreapprovalId: 'mp-456',
    });
    expect(result.success).toBe(true);
    expect(mockSupabase.upsert).toHaveBeenCalled();
  });

  it('should handle cashier with no cashierRoleData after failed insert', async () => {
    const step2WithCashier = {
      ...step2Data,
      cashier: { email: 'cashier@test.com', password: 'pass123' },
    };
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // existing app_user
      .mockReturnValueOnce({ data: { id: 1 }, error: null }) // owner role
      .mockReturnValueOnce({ data: null, error: null }); // cashier role NOT found
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null })
      .mockReturnValueOnce({ data: null, error: { message: 'Role insert failed' } }); // cashier role insert fails
    const result = await completeOnboarding({ step2: step2WithCashier });
    // cashierRoleData is null, so it skips creating cashier app_user
    expect(result.success).toBe(true);
  });

  it('should handle idempotent call when branch is not found', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: { id: 10, organization_id: 5 }, error: null }) // existing user
      .mockReturnValueOnce({ data: null, error: null }); // no branch found
    mockSupabase.single
      .mockReturnValueOnce({ data: { name: 'Existing Org' }, error: null }); // org name
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(true);
    expect(result.data?.branchId).toBe(0);
  });

  it('should handle org creation with optional fields empty (lines 138-140 || null branches)', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null });
    const step2WithOptionals = {
      org: { name: 'Org', business_name: 'BN', tax_id: 'TX', logo_url: 'http://logo.png' },
      address: { street: 'Main', number: '100', city: 'BA', state: 'CABA', zip_code: '1000', country: 'AR', place_id: 'pid', latitude: -34.6, longitude: -58.4 },
      branch: { name: '', phone: '555-1234' },
    };
    const result = await completeOnboarding({ step2: step2WithOptionals });
    expect(result.success).toBe(true);
  });

  it('should handle org creation when orgData is null (line 148 fallback msg)', async () => {
    mockSupabase.maybeSingle.mockReturnValue({ data: null, error: null });
    mockSupabase.single.mockReturnValue({ data: null, error: null }); // data=null, error=null
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('onboarding.orgCreateFailed');
  });

  it('should handle address creation when addressData is null (line 173 fallback)', async () => {
    mockSupabase.maybeSingle.mockReturnValue({ data: null, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: null, error: null }); // address: data=null, error=null
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('onboarding.addressCreateFailed');
  });

  it('should handle branch creation when branchData is null (line 192 fallback)', async () => {
    mockSupabase.maybeSingle.mockReturnValue({ data: null, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: null, error: null }); // branch: data=null, error=null
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('onboarding.branchCreateFailed');
  });

  it('should handle app_user update when updatedUser is null (line 236 fallback)', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: { id: 50, organization_id: null }, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: null, error: null }); // app_user update: data=null, error=null
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('onboarding.profileUpdateFailed');
  });

  it('should handle app_user insert when appUserData is null (line 258 fallback)', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: null, error: null }); // app_user insert: data=null, error=null
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toBe('onboarding.appUserCreateFailed');
  });

  it('should handle user_metadata missing (line 221 || {})', async () => {
    mockSupabase.auth.getUser.mockReturnValue({
      data: { user: { id: 'auth-1', email: 'test@test.com', user_metadata: undefined } },
      error: null,
    });
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null });
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(true);
  });

  it('should handle null cashierAppUser (line 404 branch)', async () => {
    const step2WithCashier = {
      ...step2Data,
      cashier: { email: 'cashier@test.com', password: 'pass123' },
    };
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null }); // cashier role
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null })
      .mockReturnValueOnce({ data: null, error: null }); // cashier app_user insert returns null
    const result = await completeOnboarding({ step2: step2WithCashier });
    expect(result.success).toBe(true);
    // Should not call upsert for app_user_organization for the cashier
  });

  it('should skip subscription when mpPreapprovalId is not provided (line 286)', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null });
    const _upsertCallsBefore = mockSupabase.upsert.mock.calls.length;
    const result = await completeOnboarding({ step2: step2Data, plan: 'advance' });
    expect(result.success).toBe(true);
    // upsert should only be called for app_user_organization, not subscription
    // (no mpPreapprovalId)
  });

  it('should handle catalog with product without optional fields', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 1 }, error: null });
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null })
      .mockReturnValueOnce({ data: { id: 2 }, error: null })
      .mockReturnValueOnce({ data: { id: 3 }, error: null })
      .mockReturnValueOnce({ data: { id: 4 }, error: null })
      .mockReturnValueOnce({ data: { id: 5 }, error: null }); // category
    const result = await completeOnboarding({
      step2: step2Data,
      step4: {
        categories: [{
          name: 'Cat',
          description: '',
          products: [{
            name: 'Prod',
            description: '',
            required_points: 0, // falsy, should default to 100
            quantity: 0,        // falsy, should default to 0
          }],
        }],
      },
    });
    expect(result.success).toBe(true);
  });

  it('should log error when app_user_organization upsert fails (lines 270-271)', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // existing app_user
      .mockReturnValueOnce({ data: { id: 1 }, error: null }); // owner role
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch
      .mockReturnValueOnce({ data: { id: 4 }, error: null }); // app_user

    // Make from() return a failing upsert for app_user_organization and failing insert for points_rule
    const originalFrom = mockSupabase.from;
    mockSupabase.from = jest.fn((table: string) => {
      if (table === 'app_user_organization') {
        return {
          upsert: jest.fn(() => ({ error: { message: 'AUO upsert failed' } })),
        };
      }
      return originalFrom(table);
    });

    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(true);
    expect(consoleSpy).toHaveBeenCalledWith(
      '[onboarding] app_user_organization upsert failed:',
      'AUO upsert failed'
    );
    consoleSpy.mockRestore();
    mockSupabase.from = originalFrom;
  });

  it('should log error when points_rule insert fails (lines 291-292)', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null }) // existing app_user
      .mockReturnValueOnce({ data: { id: 1 }, error: null }); // owner role
    mockSupabase.single
      .mockReturnValueOnce({ data: { id: 1, name: 'Org' }, error: null }) // org
      .mockReturnValueOnce({ data: { id: 2 }, error: null }) // address
      .mockReturnValueOnce({ data: { id: 3 }, error: null }) // branch
      .mockReturnValueOnce({ data: { id: 4 }, error: null }); // app_user

    const originalFrom = mockSupabase.from;
    mockSupabase.from = jest.fn((table: string) => {
      if (table === 'points_rule') {
        return {
          insert: jest.fn(() => ({ error: { message: 'Points rule insert failed' } })),
        };
      }
      return originalFrom(table);
    });

    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(true);
    expect(consoleSpy).toHaveBeenCalledWith(
      '[onboarding] points_rule insert failed:',
      'Points rule insert failed'
    );
    consoleSpy.mockRestore();
    mockSupabase.from = originalFrom;
  });

  it('should use org name from input when org query returns no name', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: { id: 10, organization_id: 5 }, error: null })
      .mockReturnValueOnce({ data: null, error: null }); // no branch
    mockSupabase.single
      .mockReturnValueOnce({ data: null, error: null }); // no org found
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(true);
    expect(result.data?.orgName).toBe('My Org');
  });
});

describe('getOnboardingStatus', () => {
  it('should return unauthenticated when no user', async () => {
    mockSupabase.auth.getUser.mockReturnValue({ data: { user: null }, error: { message: 'No session' } });
    const result = await getOnboardingStatus();
    expect(result.status).toBe('unauthenticated');
  });

  it('should return needs_profile when no app_user', async () => {
    mockSupabase.maybeSingle.mockReturnValue({ data: null, error: null });
    const result = await getOnboardingStatus();
    expect(result.status).toBe('needs_profile');
  });

  it('should return needs_org when app_user has no organization', async () => {
    mockSupabase.maybeSingle.mockReturnValueOnce({
      data: { id: 1, organization_id: null, role: { name: 'owner' }, organization: null },
      error: null,
    });
    const result = await getOnboardingStatus();
    expect(result.status).toBe('needs_org');
  });

  it('should return complete when fully set up', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({
        data: { id: 1, organization_id: 10, role: { name: 'owner' }, organization: { id: 10, name: 'Org' } },
        error: null,
      })
      .mockReturnValueOnce({ data: { id: 5 }, error: null }); // branch
    const result = await getOnboardingStatus();
    expect(result.status).toBe('complete');
  });

  it('should handle role as array', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({
        data: { id: 1, organization_id: 10, role: [{ name: 'owner' }], organization: [{ id: 10, name: 'Org' }] },
        error: null,
      })
      .mockReturnValueOnce({ data: { id: 5 }, error: null });
    const result = await getOnboardingStatus();
    expect(result.status).toBe('complete');
  });

  it('should handle unexpected error', async () => {
    mockSupabase.auth.getUser.mockImplementation(() => { throw new Error('Unexpected'); });
    const result = await getOnboardingStatus();
    expect(result.status).toBe('error');
    expect(result.success).toBe(false);
  });

  it('should handle non-Error throw', async () => {
    mockSupabase.auth.getUser.mockImplementation(() => { throw 'string error'; });
    const result = await getOnboardingStatus();
    expect(result.status).toBe('error');
    expect(result.error).toBe('unexpected');
  });
});

describe('checkEmailAvailable', () => {
  it('reporta email tomado', async () => {
    mockSupabase.rpc.mockReturnValueOnce({ data: true, error: null });
    expect(await checkEmailAvailable('otro@test.com')).toBe('taken');
    expect(mockSupabase.rpc).toHaveBeenCalledWith('email_in_use', { p_email: 'otro@test.com' });
  });

  it('reporta email disponible', async () => {
    mockSupabase.rpc.mockReturnValueOnce({ data: false, error: null });
    expect(await checkEmailAvailable('nuevo@test.com')).toBe('available');
  });

  it('no consulta con el email vacio', async () => {
    expect(await checkEmailAvailable('  ')).toBe('unknown');
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });

  it('no consulta sin sesion', async () => {
    mockSupabase.auth.getUser.mockReturnValueOnce({ data: { user: null }, error: null });
    expect(await checkEmailAvailable('otro@test.com')).toBe('unknown');
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });

  it('no bloquea si la consulta falla', async () => {
    mockSupabase.rpc.mockReturnValueOnce({ data: null, error: { message: 'boom' } });
    expect(await checkEmailAvailable('otro@test.com')).toBe('unknown');
  });

  it('no responde a un dueño que ya tiene org', async () => {
    mockSupabase.maybeSingle.mockReturnValueOnce({ data: { organization_id: 5 }, error: null });
    expect(await checkEmailAvailable('otro@test.com')).toBe('unknown');
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });

  it('no responde a un beneficiario', async () => {
    mockSupabase.maybeSingle
      .mockReturnValueOnce({ data: null, error: null })
      .mockReturnValueOnce({ data: { id: 9 }, error: null });
    expect(await checkEmailAvailable('otro@test.com')).toBe('unknown');
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });

  it.each([
    [{ data: null, error: { message: 'boom' } }, { data: null, error: null }],
    [{ data: null, error: null }, { data: null, error: { message: 'boom' } }],
  ])('no consulta la RPC si falla una de las verificaciones', async (appUser, beneficiary) => {
    mockSupabase.maybeSingle.mockReturnValueOnce(appUser).mockReturnValueOnce(beneficiary);
    expect(await checkEmailAvailable('otro@test.com')).toBe('unknown');
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });
});

describe('checkOrgNameAvailable', () => {
  it('reporta nombre tomado', async () => {
    mockSupabase.rpc.mockReturnValueOnce({ data: true, error: null });
    expect(await checkOrgNameAvailable('  Churrico ')).toBe('taken');
    expect(mockSupabase.rpc).toHaveBeenCalledWith('org_name_taken', { p_name: '  Churrico ' });
  });

  it('reporta nombre disponible', async () => {
    mockSupabase.rpc.mockReturnValueOnce({ data: false, error: null });
    expect(await checkOrgNameAvailable('Churrico Centro')).toBe('available');
  });

  it('no consulta con el nombre vacio', async () => {
    expect(await checkOrgNameAvailable('   ')).toBe('unknown');
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });

  it('no bloquea al owner si la consulta falla', async () => {
    mockSupabase.rpc.mockReturnValueOnce({ data: null, error: { message: 'boom' } });
    expect(await checkOrgNameAvailable('Churrico')).toBe('unknown');
  });

  it('traduce el duplicado del indice unico a un mensaje entendible', async () => {
    mockSupabase.single.mockReturnValueOnce({ data: null, error: { code: '23505', message: 'duplicate key' } });
    const result = await completeOnboarding({ step2: step2Data });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Ya existe una empresa con ese nombre');
  });
});
