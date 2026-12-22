import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';

import { getOwnerProfile } from '@/actions/dashboard/organization/owner-profile';
import OwnerProfilePage from '@/app/dashboard/organization/[id]/page';
import { getCurrentUser } from '@/lib/auth/get-current-user';
import type { OwnerProfile } from '@/types/owner-profile';

jest.mock('@/actions/dashboard/organization/owner-profile', () => ({ getOwnerProfile: jest.fn() }));
jest.mock('@/lib/auth/get-current-user', () => ({ getCurrentUser: jest.fn() }));
jest.mock('@/components/dashboard/organization/owner-profile-dialog', () => ({
  OwnerProfileDialog: () => <button type="button">edit</button>,
}));
jest.mock('@/components/dashboard/organization/hidden-toggle', () => ({
  __esModule: true,
  default: ({ hidden }: { hidden: boolean }) => <button type="button">{hidden ? 'show' : 'hide'}</button>,
}));
jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}));
jest.mock('next-intl/server', () => ({
  getTranslations: jest.fn(async () => (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key)),
  getLocale: jest.fn(async () => 'es-AR'),
  getFormatter: jest.fn(async () => ({ number: (n: number) => String(n), relativeTime: () => 'hace 2 horas' })),
}));

const admin = { id: '18', role: { name: 'admin' } };

const profile: OwnerProfile = {
  organization: {
    id: 4,
    name: 'Panadería del Parque',
    industry: 'gastronomy',
    logo_url: 'https://x.test/logo.png',
    plan: 'advance',
    previous_plan: 'trial',
    plan_changed_at: '2026-12-01T12:00:00Z',
    published_at: '2026-11-01T00:00:00Z',
    hidden_by_admin: false,
    contact_email: null,
    contact_phone: null,
    business_name: 'Panadería SRL',
    tax_id: '30-1',
    creation_date: '2026-10-01',
  },
  branchPhone: '0261 555-1234',
  owner: { id: 9, first_name: 'María', last_name: 'González', email: 'maria@example.com' },
  address: { street: 'San Martín', number: '100', city: 'Mendoza', state: 'Mendoza', zip_code: null },
  crm: { account_manager: 'CJ', internal_notes: 'Llamar los lunes' },
  usage: { beneficiaries: 920, operations: 1240, rewards: 12, redemptions: 86, branches: 2, cashiers: 4, lastOperation: '2026-12-22T10:00:00Z' },
  history: [
    { id: 1, category: 'growth', status: 'contacted', assigned_to: 'CJ', last_contact_at: '2026-12-20', notes: 'Quiere Pro', detected_at: '2026-12-18T12:00:00Z' },
    { id: 2, category: 'activation', status: 'resolved', assigned_to: null, last_contact_at: null, notes: null, detected_at: '2026-10-05T12:00:00Z' },
  ],
};

const renderPage = async (id = '4') => render(await OwnerProfilePage({ params: Promise.resolve({ id }) }));

describe('OwnerProfilePage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getCurrentUser as jest.Mock).mockResolvedValue(admin);
    (notFound as jest.Mock).mockImplementation(() => {
      throw new Error('NEXT_NOT_FOUND');
    });
  });

  it('muestra cabecera, contacto, uso, datos comerciales, acciones e historial', async () => {
    (getOwnerProfile as jest.Mock).mockResolvedValue(profile);
    await renderPage();

    expect(screen.getByRole('heading', { name: 'Panadería del Parque' })).toBeInTheDocument();
    expect(screen.getByText('gastronomy · Mendoza')).toBeInTheDocument();
    expect(screen.getByText('published')).toBeInTheDocument();
    expect(screen.queryByText('blocked')).not.toBeInTheDocument();
    expect(screen.getByText('María González')).toBeInTheDocument();
    // sin contacto de la org: email del owner y teléfono de la sucursal
    expect(screen.getByText('maria@example.com')).toBeInTheDocument();
    expect(screen.getByText('0261 555-1234')).toBeInTheDocument();
    expect(screen.getByText('1240')).toBeInTheDocument();
    expect(screen.getByText('hace 2 horas')).toBeInTheDocument();
    expect(screen.getByText('Panadería SRL · 30-1')).toBeInTheDocument();
    expect(screen.getByText('San Martín 100, Mendoza, Mendoza')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /actions.whatsapp/ })).toHaveAttribute('href', 'https://wa.me/5492615551234');
    expect(screen.getByRole('link', { name: /actions.email/ })).toHaveAttribute('href', 'mailto:maria@example.com');
    expect(screen.getByText('actions.block')).toBeInTheDocument();
    expect(screen.getByText(/history.planChange/)).toBeInTheDocument();
    expect(screen.getByText('Quiere Pro')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'history.messages' })).toHaveAttribute('href', '/dashboard/messages?org=4');
  });

  it('club bloqueado, sin logo, rubro libre, sin contacto ni actividad', async () => {
    (getOwnerProfile as jest.Mock).mockResolvedValue({
      ...profile,
      organization: {
        ...profile.organization,
        logo_url: null,
        industry: 'Ferretería',
        published_at: null,
        hidden_by_admin: true,
        plan_changed_at: null,
        business_name: null,
        tax_id: null,
        contact_phone: '+54 9 11 5555-1234',
      },
      branchPhone: null,
      owner: null,
      address: null,
      crm: { account_manager: null, internal_notes: null },
      usage: { ...profile.usage, lastOperation: null },
      history: [],
    });
    await renderPage();

    expect(screen.getByText('Ferretería')).toBeInTheDocument();
    expect(screen.getByText('unpublished')).toBeInTheDocument();
    expect(screen.getByText('blocked')).toBeInTheDocument();
    expect(screen.getByText('actions.unblock')).toBeInTheDocument();
    expect(screen.getByText('usage.never')).toBeInTheDocument();
    expect(screen.getByText('actions.emailMissing')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /actions.whatsapp/ })).toHaveAttribute('href', 'https://wa.me/5491155551234');
    expect(screen.getByText('history.empty')).toBeInTheDocument();
    expect(screen.queryByText(/history.planChange/)).not.toBeInTheDocument();
  });

  it('sin teléfono ni rubro ni provincia', async () => {
    (getOwnerProfile as jest.Mock).mockResolvedValue({
      ...profile,
      organization: { ...profile.organization, industry: null },
      branchPhone: null,
      address: { street: null, number: null, city: null, state: null, zip_code: null },
    });
    await renderPage();
    expect(screen.getByText('actions.whatsappMissing')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it.each([
    ['un owner', { id: '1', role: { name: 'owner' } }, '4'],
    ['un id inválido', admin, 'abc'],
  ])('404 para %s', async (_, user, id) => {
    (getCurrentUser as jest.Mock).mockResolvedValue(user);
    await expect(renderPage(id)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getOwnerProfile).not.toHaveBeenCalled();
  });

  it('404 si la org no existe', async () => {
    (getOwnerProfile as jest.Mock).mockResolvedValue(null);
    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
