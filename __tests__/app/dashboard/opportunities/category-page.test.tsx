import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';

import OpportunityCategoryPage from '@/app/dashboard/opportunities/[category]/page';

const mockUser = jest.fn();
jest.mock('@/lib/auth/get-current-user', () => ({ getCurrentUser: () => mockUser() }));

const mockDetect = jest.fn();
jest.mock('@/actions/dashboard/opportunity/actions', () => ({ detectOpportunities: () => mockDetect() }));

const mockFrom = jest.fn();
jest.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: mockFrom }) }));

jest.mock('@/components/dashboard/opportunity/opportunity-card', () => ({
  OpportunityCard: ({ opportunity, owners }: { opportunity: { id: number }; owners: unknown[] }) => (
    <div data-testid="card">{`${opportunity.id}:${owners.length}`}</div>
  ),
}));

jest.mock('@/components/dashboard/opportunity/activation-pending', () => ({
  ActivationPending: () => <div data-testid="activation-pending" />,
}));

function chain(result: unknown) {
  const c: Record<string, jest.Mock | unknown> = {};
  for (const m of ['select', 'eq', 'in', 'order']) c[m] = jest.fn(() => c);
  c.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
  return c as Record<string, jest.Mock>;
}

const call = (category: string, status?: string) =>
  OpportunityCategoryPage({ params: Promise.resolve({ category }), searchParams: Promise.resolve({ status }) });

describe('OpportunityCategoryPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser.mockResolvedValue({ role: { name: 'admin' } });
    (notFound as unknown as jest.Mock).mockImplementation(() => {
      throw new Error('NEXT_NOT_FOUND');
    });
  });

  it('no existe para owners', async () => {
    mockUser.mockResolvedValue({ role: { name: 'owner' } });
    await expect(call('activacion')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('404 con una categoria desconocida', async () => {
    await expect(call('otra')).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(call('constructor')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('detecta, lista las abiertas por defecto y junta los owners por club', async () => {
    const opps = chain({ data: [{ id: 1, organization_id: 4 }, { id: 2, organization_id: 9 }] });
    const owners = chain({ data: [{ organization_id: 4 }, { organization_id: 4 }] });
    mockFrom.mockReturnValueOnce(opps).mockReturnValueOnce(owners);

    render(await call('crecimiento'));

    expect(mockDetect).toHaveBeenCalled();
    expect(opps.eq).toHaveBeenCalledWith('category', 'growth');
    expect(opps.in).toHaveBeenCalledWith('status', ['new', 'contacted', 'following']);
    expect(owners.in).toHaveBeenCalledWith('organization_id', [4, 9]);
    expect(screen.getAllByTestId('card').map((c) => c.textContent)).toEqual(['1:2', '2:0']);
    expect(screen.getByRole('link', { name: 'filters.open' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByTestId('activation-pending')).not.toBeInTheDocument();
  });

  it('activacion suma el panel de owners pendientes', async () => {
    mockFrom.mockReturnValueOnce(chain({ data: [] }));
    render(await call('activacion'));
    expect(screen.getByTestId('activation-pending')).toBeInTheDocument();
  });

  it('filtra por un estado puntual', async () => {
    const opps = chain({ data: [] });
    mockFrom.mockReturnValueOnce(opps);
    render(await call('retencion', 'discarded'));
    expect(opps.eq).toHaveBeenCalledWith('status', 'discarded');
    expect(screen.getByText('empty')).toBeInTheDocument();
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });

  it('"todas" no filtra por estado y tolera nulos', async () => {
    const opps = chain({ data: [{ id: 3, organization_id: 5 }] });
    mockFrom.mockReturnValueOnce(opps).mockReturnValueOnce(chain({ data: null }));
    render(await call('baja-utilizacion', 'all'));
    expect(opps.in).not.toHaveBeenCalled();
    expect(opps.eq).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('card')).toHaveTextContent('3:0');
  });

  it('data nula = vacio', async () => {
    mockFrom.mockReturnValueOnce(chain({ data: null }));
    render(await call('activacion', 'cualquiera'));
    expect(screen.getByText('empty')).toBeInTheDocument();
  });
});
