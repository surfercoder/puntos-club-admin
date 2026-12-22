const mockSend = jest.fn();
jest.mock('@/lib/resend', () => ({ resend: { emails: { send: (...a: unknown[]) => mockSend(...a) } }, EMAIL_FROM: 'PC <x@y>' }));
const mockCapture = jest.fn();
jest.mock('@sentry/nextjs', () => ({ captureException: (...a: unknown[]) => mockCapture(...a) }));

import { changeOrgPlan, sendPlatformAlert } from '@/lib/platform-alerts';

/** org = lo que devuelve el SELECT; changed = filas que tocó el UPDATE condicional. */
function makeAdmin(org: { name: string; plan: string } | null, changed: unknown[] | null = [{ id: 1 }]) {
  const updates: { payload: unknown; eqs: unknown[][] }[] = [];
  const admin = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: org }) }) }),
      update: (payload: unknown) => {
        const entry = { payload, eqs: [] as unknown[][] };
        updates.push(entry);
        const chain = {
          eq: (...a: unknown[]) => {
            entry.eqs.push(a);
            return Object.assign(Promise.resolve({}), chain);
          },
          select: () => Promise.resolve({ data: changed }),
        };
        return chain;
      },
    }),
  };
  return { admin: admin as never, updates };
}

describe('changeOrgPlan', () => {
  const env = process.env;
  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...env, RESEND_API_KEY: 'k' };
    mockSend.mockResolvedValue({ error: null });
  });
  afterAll(() => {
    process.env = env;
  });

  const subject = () => mockSend.mock.calls[0][0].subject;

  it.each([
    ['trial', 'advance', 'Nueva suscripción paga: Club'],
    ['pro', 'advance', 'Downgrade de plan: Club'],
    ['advance', 'pro', 'Upgrade de plan: Club'],
    ['pro', 'trial', 'Baja de suscripción: Club'],
  ])('%s → %s manda "%s"', async (from, to, expected) => {
    const { admin, updates } = makeAdmin({ name: 'Club', plan: from });
    await changeOrgPlan(admin, 3, to);
    expect(updates[0]).toEqual({
      payload: { plan: to, previous_plan: from, plan_changed_at: expect.any(String) },
      eqs: [['id', 3], ['plan', from]],
    });
    expect(subject()).toBe(expected);
  });

  it('no escribe ni avisa si el plan ya es ese (pago mensual, verify + webhook)', async () => {
    const { admin, updates } = makeAdmin({ name: 'Club', plan: 'pro' });
    await changeOrgPlan(admin, 3, 'pro');
    expect(updates).toHaveLength(0);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('no avisa si otro request le ganó el UPDATE, pero igual escribe el plan', async () => {
    const { admin, updates } = makeAdmin({ name: 'Club', plan: 'trial' }, []);
    await changeOrgPlan(admin, 3, 'pro');
    // 3 UPDATE condicionales (reintenta releyendo) y recién ahí la escritura ciega.
    expect(updates).toHaveLength(4);
    expect(updates[3]).toEqual({ payload: { plan: 'pro' }, eqs: [['id', 3]] });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('tampoco avisa si el UPDATE no devuelve filas', async () => {
    const { admin } = makeAdmin({ name: 'Club', plan: 'trial' }, null);
    await changeOrgPlan(admin, 3, 'pro');
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('sin org igual escribe el plan, sin alerta', async () => {
    const { admin, updates } = makeAdmin(null);
    await changeOrgPlan(admin, 3, 'pro');
    expect(updates[0]).toEqual({ payload: { plan: 'pro' }, eqs: [['id', 3]] });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('usa el id y un guion si la org no tiene nombre ni plan', async () => {
    const { admin } = makeAdmin({ name: null, plan: null } as never);
    await changeOrgPlan(admin, 3, 'pro');
    expect(mockSend.mock.calls[0][0].html).toContain('#3');
    expect(mockSend.mock.calls[0][0].html).toContain('—');
  });
});

describe('sendPlatformAlert', () => {
  const env = process.env;
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    process.env = env;
  });

  it('manda a los dos socios y escapa el título', async () => {
    process.env = { ...env, RESEND_API_KEY: 'k' };
    mockSend.mockResolvedValue({ error: null });
    await sendPlatformAlert('S', '<b>', 'intro', '<p>x</p>');
    const arg = mockSend.mock.calls[0][0];
    expect(arg.to).toEqual(['acassani@puntosclub.com.ar', 'cjschmidt@puntosclub.com.ar']);
    expect(arg.html).toContain('&lt;b&gt;');
  });

  it('sin RESEND_API_KEY solo loguea', async () => {
    process.env = { ...env, RESEND_API_KEY: '' };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await sendPlatformAlert('S', 'h', 'i', '');
    expect(mockSend).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
  });

  it('si Resend falla no tira y avisa a Sentry', async () => {
    process.env = { ...env, RESEND_API_KEY: 'k' };
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSend.mockResolvedValue({ error: { message: 'boom' } });
    await expect(sendPlatformAlert('S', 'h', 'i', '')).resolves.toBeUndefined();
    expect(mockCapture).toHaveBeenCalled();
  });
});
