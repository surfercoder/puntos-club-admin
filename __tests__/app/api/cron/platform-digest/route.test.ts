const mockAlert = jest.fn();
jest.mock('@/lib/platform-alerts', () => ({ sendPlatformAlert: (...a: unknown[]) => mockAlert(...a) }));

const mockOrgs = jest.fn();
const mockRpc = jest.fn();
const mockPurchases = jest.fn();
const mockIn = jest.fn();
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: jest.fn(() => ({
    rpc: (...a: unknown[]) => mockRpc(...a),
    from: (table: string) =>
      table === 'organization'
        ? { select: () => mockOrgs() }
        : {
            select: () => ({
              in: (...a: unknown[]) => {
                mockIn(...a);
                return { eq: () => ({ gte: () => mockPurchases() }) };
              },
            }),
          },
  })),
}));

import { GET } from '@/app/api/cron/platform-digest/route';

const NOW = new Date('2026-12-22T12:00:00Z');
const inDays = (d: number) => new Date(NOW.getTime() + d * 86400000).toISOString();

function request(authorization?: string) {
  return { headers: { get: () => authorization ?? null } } as never;
}

async function run() {
  const res = await GET(request('Bearer s3cret'));
  return { status: res.status, body: await res.json() };
}

describe('GET /api/cron/platform-digest', () => {
  const env = process.env;
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(NOW);
    process.env = { ...env, CRON_SECRET: 's3cret' };
    mockRpc.mockResolvedValue({ data: null });
    mockPurchases.mockResolvedValue({ data: [] });
  });
  afterEach(() => {
    jest.useRealTimers();
    process.env = env;
  });

  it('401 sin el secreto correcto o sin secreto configurado', async () => {
    expect((await GET(request('Bearer nope'))).status).toBe(401);
    process.env = { ...env, CRON_SECRET: '' };
    expect((await GET(request('Bearer '))).status).toBe(401);
  });

  it('500 si falla la query de orgs', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockOrgs.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect((await run()).status).toBe(500);
  });

  it('500 si falla el resumen de uso o la query de ventas, sin mandar nada', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockOrgs.mockResolvedValue({ data: [{ id: 4, name: 'T', plan: 'trial', promo_ends_at: null }], error: null });
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'rpc' } });
    expect((await run()).status).toBe(500);
    mockPurchases.mockResolvedValueOnce({ data: null, error: { message: 'sales' } });
    expect((await run()).status).toBe(500);
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it('arma las tres secciones y manda un solo mail', async () => {
    mockOrgs.mockResolvedValue({
      data: [
        { id: 1, name: 'Vence', plan: 'pro', promo_ends_at: inDays(10) },
        { id: 2, name: 'Lejos', plan: 'pro', promo_ends_at: inDays(90) },
        { id: 3, name: 'Vencida', plan: 'advance', promo_ends_at: inDays(-5) },
        { id: 4, name: 'Trial', plan: 'trial', promo_ends_at: null },
      ],
      error: null,
    });
    mockRpc.mockImplementation((_fn: string, { org_id }: { org_id: number }) =>
      Promise.resolve({
        data:
          org_id === 4
            ? {
                features: [
                  { feature: 'beneficiaries', should_warn: true, current_usage: 45, limit_value: 50 },
                  { feature: 'otra', should_warn: true, current_usage: 1, limit_value: 1 },
                  { feature: 'cashiers', should_warn: false, current_usage: 0, limit_value: 2 },
                ],
              }
            : org_id === 1
              ? { features: null }
              : null,
      })
    );
    mockPurchases.mockResolvedValue({
      data: [{ organization_id: 4 }, { organization_id: 4 }, { organization_id: 9 }],
    });

    const { body } = await run();

    expect(body).toEqual({ promos: 1, nearLimit: 1, activeTrials: 2 });
    expect(mockIn).toHaveBeenCalledWith('organization_id', [4]);
    const html = mockAlert.mock.calls[0][3] as string;
    expect(html).toContain('Vence');
    expect(html).not.toContain('Lejos');
    expect(html).toContain('Beneficiarios 45/50, otra 1/1');
    expect(html).toContain('2 ventas');
    expect(html).toContain('#9');
    expect(html).toContain('1 venta en');
  });

  it('sin novedades no manda mail', async () => {
    mockOrgs.mockResolvedValue({ data: [{ id: 2, name: 'Pro', plan: 'pro', promo_ends_at: null }], error: null });
    const { body } = await run();
    expect(body).toEqual({ promos: 0, nearLimit: 0, activeTrials: 0 });
    expect(mockIn).not.toHaveBeenCalled();
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it('tolera orgs y ventas nulas', async () => {
    mockOrgs.mockResolvedValue({ data: null, error: null });
    expect((await run()).body).toEqual({ promos: 0, nearLimit: 0, activeTrials: 0 });
    mockOrgs.mockResolvedValue({ data: [{ id: 4, name: 'T', plan: 'trial', promo_ends_at: null }], error: null });
    mockPurchases.mockResolvedValue({ data: null });
    expect((await run()).body.activeTrials).toBe(0);
  });
});
