import { getOwnerProfile, updateOwnerProfileAction } from '@/actions/dashboard/organization/owner-profile';
import { EMPTY_ACTION_STATE } from '@/lib/action-state';

const mockRequireUser = jest.fn();
jest.mock('@/lib/auth/require-user', () => ({ requireUser: () => mockRequireUser() }));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));

// Cada from(tabla) devuelve el siguiente resultado de la cola de esa tabla, en orden de llamada.
let queues: Record<string, unknown[]> = {};
const calls: { table: string; method: string; args: unknown[] }[] = [];
function builder(table: string) {
  const result = queues[table]?.shift() ?? { data: null, error: null };
  const b: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(result).then(ok, ko),
  };
  for (const m of ['select', 'eq', 'neq', 'gte', 'order', 'limit', 'maybeSingle', 'update', 'insert', 'upsert']) {
    b[m] = (...args: unknown[]) => {
      calls.push({ table, method: m, args });
      return b;
    };
  }
  return b;
}
jest.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: (t: string) => builder(t) }) }));

const admin = { id: '18', role: { name: 'admin' } };
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
};
const valid = {
  organization_id: '4',
  owner_id: '9',
  first_name: ' Ana ',
  last_name: 'Pérez',
  contact_phone: '261 555 1234',
  contact_email: 'Club@Claro.test',
  name: 'Claro',
  industry: 'gastronomy',
  street: 'San Martín',
  number: '100',
  city: 'Mendoza',
  state: 'Mendoza',
  zip_code: '5500',
  business_name: '',
  tax_id: '30-1',
  internal_notes: 'Llamar los lunes',
  account_manager: 'CJ',
};

beforeEach(() => {
  queues = {};
  calls.length = 0;
  jest.clearAllMocks();
});

describe('getOwnerProfile', () => {
  beforeEach(() => mockRequireUser.mockResolvedValue(admin));

  it('solo el superadmin', async () => {
    mockRequireUser.mockResolvedValueOnce({ id: '2', role: { name: 'owner' } });
    expect(await getOwnerProfile(4)).toBeNull();
  });

  it('arma la ficha con uso del mes, última operación y teléfono de sucursal', async () => {
    queues = {
      organization: [{ data: { id: 4, name: 'Claro', branch: [{ phone: null }, { phone: '261 777' }] } }],
      app_user: [{ data: { id: 9, first_name: 'Ana', last_name: 'Pérez', email: 'ana@claro.test', role: { name: 'owner' } } }, { count: 2 }],
      address: [{ data: { street: 'San Martín', number: '100', city: null, state: 'Mendoza', zip_code: null } }],
      organization_crm: [{ data: { account_manager: 'CJ', internal_notes: null } }],
      beneficiary_organization: [{ count: 920 }],
      purchase: [{ count: 10 }, { data: { purchase_date: '2026-12-20T10:00:00Z' } }],
      redemption: [{ count: 3 }, { data: { redemption_date: '2026-12-21T10:00:00Z' } }],
      product: [{ count: 12 }],
      branch: [{ count: null }],
      opportunity: [{ data: [{ id: 1 }] }],
    };

    const p = await getOwnerProfile(4);

    expect(p).toEqual({
      organization: { id: 4, name: 'Claro' },
      branchPhone: '261 777',
      owner: { id: 9, first_name: 'Ana', last_name: 'Pérez', email: 'ana@claro.test' },
      address: { street: 'San Martín', number: '100', city: null, state: 'Mendoza', zip_code: null },
      crm: { account_manager: 'CJ', internal_notes: null },
      usage: { beneficiaries: 920, operations: 13, rewards: 12, redemptions: 3, branches: 0, cashiers: 2, lastOperation: '2026-12-21T10:00:00Z' },
      history: [{ id: 1 }],
    });
    // el mes arranca a las 00 de Argentina
    const since = calls.find((c) => c.table === 'purchase' && c.method === 'gte')?.args[1] as string;
    expect(since).toMatch(/^\d{4}-\d{2}-01T00:00:00-03:00$/);
  });

  it('sin owner, dirección, crm ni operaciones devuelve vacíos', async () => {
    queues = { organization: [{ data: { id: 4, name: 'X', branch: [] } }], opportunity: [{ data: null }] };
    const p = await getOwnerProfile(4);
    expect(p).toMatchObject({
      branchPhone: null,
      owner: null,
      address: null,
      crm: { account_manager: null, internal_notes: null },
      usage: { beneficiaries: 0, lastOperation: null },
      history: [],
    });
  });

  it('org inexistente = null', async () => {
    expect(await getOwnerProfile(99)).toBeNull();
  });
});

describe('updateOwnerProfileAction', () => {
  it('solo el superadmin', async () => {
    mockRequireUser.mockResolvedValue({ id: '1', role: { name: 'owner' } });
    const s = await updateOwnerProfileAction(EMPTY_ACTION_STATE, form(valid));
    expect(s.status).toBe('error');
    expect(calls).toHaveLength(0);
  });

  it('rechaza un organization_id inválido', async () => {
    mockRequireUser.mockResolvedValue(admin);
    const s = await updateOwnerProfileAction(EMPTY_ACTION_STATE, form({ ...valid, organization_id: 'x' }));
    expect(s.status).toBe('error');
    expect(calls).toHaveLength(0);
  });

  it('devuelve errores de campo', async () => {
    mockRequireUser.mockResolvedValue(admin);
    const s = await updateOwnerProfileAction(EMPTY_ACTION_STATE, form({ ...valid, name: ' ', contact_email: 'no' }));
    expect(s.status).toBe('error');
    expect(Object.keys(s.fieldErrors)).toEqual(expect.arrayContaining(['name', 'contact_email']));
  });

  it('guarda org, owner, dirección cambiada (sin coordenadas) y crm', async () => {
    mockRequireUser.mockResolvedValue(admin);
    queues = { address: [{ data: { id: 3, street: 'Otra', number: '100', city: 'Mendoza', state: 'Mendoza', zip_code: '5500' } }] };

    const s = await updateOwnerProfileAction(EMPTY_ACTION_STATE, form(valid));

    expect(s.status).toBe('success');
    const write = (table: string, method: string) => calls.find((c) => c.table === table && c.method === method)?.args[0];
    expect(write('organization', 'update')).toEqual({
      name: 'Claro', industry: 'gastronomy', contact_phone: '261 555 1234', contact_email: 'club@claro.test', business_name: null, tax_id: '30-1',
    });
    expect(write('app_user', 'update')).toEqual({ first_name: 'Ana', last_name: 'Pérez' });
    expect(write('address', 'update')).toEqual({
      street: 'San Martín', number: '100', city: 'Mendoza', state: 'Mendoza', zip_code: '5500', place_id: null, latitude: null, longitude: null,
    });
    expect(write('organization_crm', 'upsert')).toMatchObject({ organization_id: 4, internal_notes: 'Llamar los lunes', account_manager: 'CJ' });
  });

  it('dirección sin cambios no se toca; sin owner no renombra a nadie', async () => {
    mockRequireUser.mockResolvedValue(admin);
    queues = { address: [{ data: { id: 3, street: 'San Martín', number: '100', city: 'Mendoza', state: 'Mendoza', zip_code: '5500' } }] };
    const s = await updateOwnerProfileAction(EMPTY_ACTION_STATE, form({ ...valid, owner_id: '' }));
    expect(s.status).toBe('success');
    expect(calls.some((c) => c.table === 'address' && c.method === 'update')).toBe(false);
    expect(calls.some((c) => c.table === 'app_user')).toBe(false);
  });

  it('correo vacío se guarda como null', async () => {
    mockRequireUser.mockResolvedValue(admin);
    await updateOwnerProfileAction(EMPTY_ACTION_STATE, form({ ...valid, contact_email: ' ' }));
    expect(calls.find((c) => c.table === 'organization' && c.method === 'update')?.args[0]).toMatchObject({ contact_email: null });
  });

  it('crea la dirección si la org no tenía; vacía no crea nada', async () => {
    mockRequireUser.mockResolvedValue(admin);
    await updateOwnerProfileAction(EMPTY_ACTION_STATE, form(valid));
    expect(calls.find((c) => c.table === 'address' && c.method === 'insert')?.args[0]).toMatchObject({ organization_id: 4, street: 'San Martín' });

    calls.length = 0;
    const empty = { ...valid, street: '', number: '', city: '', state: '', zip_code: '' };
    await updateOwnerProfileAction(EMPTY_ACTION_STATE, form(empty));
    expect(calls.some((c) => c.table === 'address' && c.method === 'insert')).toBe(false);
  });

  it('compara contra columnas null de la dirección existente', async () => {
    mockRequireUser.mockResolvedValue(admin);
    queues = { address: [{ data: { id: 3, street: null, number: null, city: null, state: null, zip_code: null } }] };
    const empty = { ...valid, street: '', number: '', city: '', state: '', zip_code: '' };
    await updateOwnerProfileAction(EMPTY_ACTION_STATE, form(empty));
    expect(calls.some((c) => c.table === 'address' && c.method === 'update')).toBe(false);
  });

  it.each([
    ['organization', { error: { code: '23505', message: 'dup' } }],
    ['organization', { error: { code: '42501', message: 'rls' } }],
    ['app_user', { error: { message: 'x' } }],
    ['organization_crm', { error: { message: 'x' } }],
  ])('si falla %s devuelve error', async (table, result) => {
    mockRequireUser.mockResolvedValue(admin);
    queues = { [table]: [result] };
    const s = await updateOwnerProfileAction(EMPTY_ACTION_STATE, form(valid));
    expect(s.status).toBe('error');
    expect(s.message).toBeTruthy();
  });

  it('si falla la dirección devuelve error', async () => {
    mockRequireUser.mockResolvedValue(admin);
    queues = { address: [{ data: null }, { error: { message: 'x' } }] };
    const s = await updateOwnerProfileAction(EMPTY_ACTION_STATE, form(valid));
    expect(s.status).toBe('error');
  });
});
