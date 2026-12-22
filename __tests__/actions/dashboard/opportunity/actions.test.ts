import { detectOpportunities, updateOpportunityAction } from '@/actions/dashboard/opportunity/actions';
import { EMPTY_ACTION_STATE } from '@/lib/action-state';

const mockRequireUser = jest.fn();
jest.mock('@/lib/auth/require-user', () => ({ requireUser: () => mockRequireUser() }));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));

const mockFrom = jest.fn();
const mockRpc = jest.fn();
jest.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: mockFrom, rpc: mockRpc }) }));

const admin = { id: '18', role: { name: 'admin' } };

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
}

const valid = {
  id: '7',
  status: 'contacted',
  assigned_to: ' Agustín ',
  last_contact_at: '2026-12-22',
  next_follow_up_at: '',
  notes: '',
};

describe('detectOpportunities', () => {
  beforeEach(() => jest.clearAllMocks());

  it('llama a la RPC', async () => {
    mockRpc.mockResolvedValue({ error: null });
    await detectOpportunities();
    expect(mockRpc).toHaveBeenCalledWith('detect_opportunities');
  });

  it('si falla lo loguea y sigue', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockRpc.mockResolvedValue({ error: { message: 'boom' } });
    await expect(detectOpportunities()).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('updateOpportunityAction', () => {
  beforeEach(() => jest.clearAllMocks());

  it('guarda el seguimiento normalizando vacios a null', async () => {
    mockRequireUser.mockResolvedValue(admin);
    const eq = jest.fn().mockResolvedValue({ error: null });
    const update = jest.fn(() => ({ eq }));
    mockFrom.mockReturnValue({ update });

    const state = await updateOpportunityAction(EMPTY_ACTION_STATE, form(valid));

    expect(state.status).toBe('success');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'contacted',
      assigned_to: 'Agustín',
      last_contact_at: '2026-12-22',
      next_follow_up_at: null,
      notes: null,
    }));
    expect(eq).toHaveBeenCalledWith('id', 7);
  });

  it('solo el superadmin', async () => {
    mockRequireUser.mockResolvedValue({ id: '2', role: { name: 'owner' } });
    const state = await updateOpportunityAction(EMPTY_ACTION_STATE, form(valid));
    expect(state.status).toBe('error');
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('rechaza estado o fecha invalidos', async () => {
    mockRequireUser.mockResolvedValue(admin);
    const state = await updateOpportunityAction(
      EMPTY_ACTION_STATE,
      form({ ...valid, status: 'perdida', last_contact_at: '22/12' }),
    );
    expect(state.status).toBe('error');
    expect(Object.keys(state.fieldErrors)).toEqual(expect.arrayContaining(['status', 'last_contact_at']));
  });

  it('propaga el error de la base', async () => {
    mockRequireUser.mockResolvedValue(admin);
    mockFrom.mockReturnValue({ update: () => ({ eq: jest.fn().mockResolvedValue({ error: { code: '42501' } }) }) });
    const state = await updateOpportunityAction(EMPTY_ACTION_STATE, form({ ...valid, assigned_to: '', notes: 'x' }));
    expect(state.status).toBe('error');
  });
});
