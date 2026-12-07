import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { PublicationStatusCard } from '@/components/publication-status-card';
import { createClient } from '@/lib/supabase/client';
import { publishOrganization } from '@/actions/dashboard/organization/publication';
import { PUBLICATION_CHANGED_EVENT, summarize } from '@/lib/publication';

jest.mock('next/navigation', () => ({ usePathname: () => '/dashboard' }));
jest.mock('@/components/ui/sidebar', () => ({ useSidebar: () => ({ state: 'expanded' }) }));
jest.mock('@/components/dashboard/home/clubi', () => ({ Clubi: () => <span>clubi</span> }));
jest.mock('@/actions/dashboard/organization/publication', () => ({ publishOrganization: jest.fn() }));
jest.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  PopoverTrigger: ({ children }: React.PropsWithChildren) => <button type="button">{children}</button>,
  PopoverContent: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));

const ALL = { logo: true, description: true, branch: true, points: true, reward: true };

function mockStatus(...statuses: unknown[]) {
  const rpc = jest.fn();
  for (const s of statuses) rpc.mockResolvedValueOnce({ data: s, error: null });
  (createClient as jest.Mock).mockReturnValue({ rpc });
  return rpc;
}

describe('summarize', () => {
  it('cuenta requisitos y decide el estado', () => {
    expect(summarize({ requirements: { logo: true, description: true, branch: true }, published_at: null, auto_unpublished_at: null }))
      .toEqual({ done: 3, total: 5, percent: 60, state: 'unpublished' });
    expect(summarize({ requirements: ALL, published_at: null, auto_unpublished_at: null }).state).toBe('ready');
    expect(summarize({ requirements: {}, published_at: '2026-12-07', auto_unpublished_at: null }).state).toBe('published');
  });
});

describe('PublicationStatusCard', () => {
  beforeEach(() => jest.clearAllMocks());

  it('sin publicar: progreso, pendientes con link y botón deshabilitado', async () => {
    const rpc = mockStatus({
      requirements: { logo: true, description: true, branch: true, points: false, reward: false },
      published_at: null,
      auto_unpublished_at: null,
    });
    render(<PublicationStatusCard activeOrgId="7" />);

    expect(await screen.findByText('unpublished')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('organization_publication_status', { p_org: 7 });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '60');
    expect(screen.getByText('requirements.logo.done')).toBeInTheDocument();
    expect(screen.getByText('requirements.reward.todo').closest('a')).toHaveAttribute('href', '/dashboard/product/create');
    expect(screen.getByRole('button', { name: 'publish' })).toBeDisabled();
    expect(screen.queryByText('autoUnpublished')).not.toBeInTheDocument();
  });

  it('despublicado por el sistema: muestra el aviso y el link a pendientes', async () => {
    mockStatus({ requirements: { ...ALL, description: false }, published_at: null, auto_unpublished_at: '2026-12-07' });
    render(<PublicationStatusCard activeOrgId="7" />);

    expect(await screen.findByText('autoUnpublished')).toBeInTheDocument();
    expect(screen.getByText('viewPending')).toBeInTheDocument();
  });

  it('listo: confirma, publica y festeja', async () => {
    mockStatus(
      { requirements: ALL, published_at: null, auto_unpublished_at: null },
      { requirements: ALL, published_at: '2026-12-07', auto_unpublished_at: null },
    );
    (publishOrganization as jest.Mock).mockResolvedValue({ error: null });
    render(<PublicationStatusCard activeOrgId="7" />);

    expect(await screen.findByText('ready')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'publish' }));
    fireEvent.click(await screen.findByRole('button', { name: 'confirmPublish' }));

    await waitFor(() => expect(publishOrganization).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('publishedHint')).toBeInTheDocument());
    expect(screen.getByText('successTitle')).toBeInTheDocument();
  });

  it('cancelar cierra la confirmación sin publicar', async () => {
    mockStatus({ requirements: ALL, published_at: null, auto_unpublished_at: null });
    render(<PublicationStatusCard activeOrgId="7" />);

    fireEvent.click(await screen.findByRole('button', { name: 'publish' }));
    fireEvent.click(await screen.findByRole('button', { name: 'cancel' }));

    await waitFor(() => expect(screen.queryByText('confirmTitle')).not.toBeInTheDocument());
    expect(publishOrganization).not.toHaveBeenCalled();
  });

  it('si el servidor rechaza la publicación, avisa con un toast', async () => {
    const { toast } = jest.requireMock('sonner');
    mockStatus(
      { requirements: ALL, published_at: null, auto_unpublished_at: null },
      { requirements: { ...ALL, reward: false }, published_at: null, auto_unpublished_at: null },
    );
    (publishOrganization as jest.Mock).mockResolvedValue({ error: 'no cumple' });
    render(<PublicationStatusCard activeOrgId="7" />);

    fireEvent.click(await screen.findByRole('button', { name: 'publish' }));
    fireEvent.click(await screen.findByRole('button', { name: 'confirmPublish' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('no cumple'));
    expect(screen.queryByText('successTitle')).not.toBeInTheDocument();
  });

  it('si la acción explota (sesión vencida), libera los botones y avisa', async () => {
    const { toast } = jest.requireMock('sonner');
    mockStatus(
      { requirements: ALL, published_at: null, auto_unpublished_at: null },
      { requirements: ALL, published_at: null, auto_unpublished_at: null },
    );
    (publishOrganization as jest.Mock).mockRejectedValue(new Error('auth.sessionExpired'));
    render(<PublicationStatusCard activeOrgId="7" />);

    fireEvent.click(await screen.findByRole('button', { name: 'publish' }));
    fireEvent.click(await screen.findByRole('button', { name: 'confirmPublish' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('error'));
    expect(screen.queryByText('successTitle')).not.toBeInTheDocument();
  });

  it('vuelve a pedir el estado cuando un guardado avisa PUBLICATION_CHANGED_EVENT', async () => {
    const rpc = mockStatus(
      { requirements: { ...ALL, description: false }, published_at: null, auto_unpublished_at: null },
      { requirements: ALL, published_at: null, auto_unpublished_at: null },
    );
    render(<PublicationStatusCard activeOrgId="7" />);
    expect(await screen.findByText('unpublished')).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event(PUBLICATION_CHANGED_EVENT));
    });

    expect(await screen.findByText('ready')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('publicado: tarjeta compacta con link al club', async () => {
    mockStatus({ requirements: ALL, published_at: '2026-12-07', auto_unpublished_at: null });
    render(<PublicationStatusCard activeOrgId="7" />);

    expect(await screen.findByText('published')).toBeInTheDocument();
    expect(screen.getByText('viewClub').closest('a')).toHaveAttribute(
      'href',
      'https://puntos-club-web.vercel.app/organization/7',
    );
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('sin permiso sobre la org no muestra nada', async () => {
    const rpc = mockStatus(null);
    const { container } = render(<PublicationStatusCard activeOrgId="7" />);
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
