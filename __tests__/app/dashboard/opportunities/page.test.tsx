import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';

import OpportunitiesPage from '@/app/dashboard/opportunities/page';

const mockUser = jest.fn();
jest.mock('@/lib/auth/get-current-user', () => ({ getCurrentUser: () => mockUser() }));

describe('OpportunitiesPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (notFound as unknown as jest.Mock).mockImplementation(() => {
      throw new Error('NEXT_NOT_FOUND');
    });
  });

  it('no existe para owners', async () => {
    mockUser.mockResolvedValue({ role: { name: 'owner' } });
    await expect(OpportunitiesPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('muestra las 4 categorias y los 5 estados', async () => {
    mockUser.mockResolvedValue({ role: { name: 'admin' } });
    render(await OpportunitiesPage());
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/dashboard/opportunities/activacion',
      '/dashboard/opportunities/crecimiento',
      '/dashboard/opportunities/baja-utilizacion',
      '/dashboard/opportunities/retencion',
    ]);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
  });
});
