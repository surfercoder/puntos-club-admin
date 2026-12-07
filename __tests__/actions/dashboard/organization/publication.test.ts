const mockMaybeSingle = jest.fn();
const mockUpdate = jest.fn();
const mockEq = jest.fn();
const mockSupabase = {
  from: jest.fn(() => ({ update: mockUpdate })),
};
mockUpdate.mockReturnValue({ eq: mockEq });
mockEq.mockReturnValue({ select: () => ({ maybeSingle: mockMaybeSingle }) });

const mockOrgId = jest.fn();
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn(async () => mockSupabase) }));
jest.mock('@/lib/auth/require-user', () => ({ requireUser: jest.fn(async () => ({ id: 1 })) }));
jest.mock('@/lib/auth/get-active-org-id', () => ({ getActiveOrgIdFilter: () => mockOrgId() }));
jest.mock('@/lib/error-handler', () => ({
  errorText: jest.fn(async (key: string) => key),
  translateError: jest.fn(async (e: { message: string }) => e.message),
}));

import { publishOrganization } from '@/actions/dashboard/organization/publication';

describe('publishOrganization', () => {
  beforeEach(() => jest.clearAllMocks());

  it('publica la org activa', async () => {
    mockOrgId.mockResolvedValue(7);
    mockMaybeSingle.mockResolvedValue({ data: { id: 7 }, error: null });

    await expect(publishOrganization()).resolves.toEqual({ error: null });
    expect(mockSupabase.from).toHaveBeenCalledWith('organization');
    expect(mockUpdate).toHaveBeenCalledWith({ published_at: expect.any(String) });
    expect(mockEq).toHaveBeenCalledWith('id', 7);
  });

  it('devuelve el error del trigger cuando no cumple', async () => {
    mockOrgId.mockResolvedValue(7);
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: 'PUBLISH_REQUIREMENTS_NOT_MET' } });

    await expect(publishOrganization()).resolves.toEqual({ error: 'PUBLISH_REQUIREMENTS_NOT_MET' });
  });

  it('sin org activa o sin fila actualizada (RLS) es forbidden', async () => {
    mockOrgId.mockResolvedValue(null);
    await expect(publishOrganization()).resolves.toEqual({ error: 'db.forbidden' });

    mockOrgId.mockResolvedValue(7);
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(publishOrganization()).resolves.toEqual({ error: 'db.forbidden' });
  });
});
