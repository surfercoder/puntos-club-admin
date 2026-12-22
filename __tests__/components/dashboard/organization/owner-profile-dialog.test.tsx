import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { toast } from 'sonner';

import { OwnerProfileDialog } from '@/components/dashboard/organization/owner-profile-dialog';
import type { OwnerProfile } from '@/types/owner-profile';

jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/actions/dashboard/organization/owner-profile', () => ({ updateOwnerProfileAction: jest.fn() }));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useActionState: jest.fn(),
}));

const formAction = jest.fn();
const setState = (state: object, pending = false) =>
  (React.useActionState as jest.Mock).mockReturnValue([{ status: '', message: '', fieldErrors: {}, ...state }, formAction, pending]);

const profile = {
  organization: {
    id: 4,
    name: 'Claro',
    industry: 'gastronomy',
    contact_email: null,
    contact_phone: null,
    business_name: 'Claro SRL',
    tax_id: '30-1',
  },
  branchPhone: '261 777',
  owner: { id: 9, first_name: 'Ana', last_name: 'Pérez', email: 'ana@claro.test' },
  address: { street: 'San Martín', number: '100', city: 'Mendoza', state: 'Mendoza', zip_code: '5500' },
  crm: { account_manager: 'CJ', internal_notes: 'Notas' },
} as unknown as OwnerProfile;

const open = () => fireEvent.click(screen.getByRole('button', { name: /actions.edit/ }));

describe('OwnerProfileDialog', () => {
  beforeEach(() => jest.clearAllMocks());

  it('precarga los 9 datos, con el contacto de respaldo', () => {
    setState({});
    render(<OwnerProfileDialog profile={profile} />);
    open();
    expect(screen.getByLabelText('fields.first_name')).toHaveValue('Ana');
    expect(screen.getByLabelText('fields.contact_phone')).toHaveValue('261 777');
    expect(screen.getByLabelText('fields.contact_email')).toHaveValue('ana@claro.test');
    expect(screen.getByLabelText('fields.industry')).toHaveValue('gastronomy');
    expect(screen.getByLabelText('fields.zip_code')).toHaveValue('5500');
    expect(screen.getByLabelText('fields.tax_id')).toHaveValue('30-1');
    expect(screen.getByLabelText('fields.account_manager')).toHaveValue('CJ');
    expect(screen.getByLabelText('fields.internal_notes')).toHaveValue('Notas');
    expect(screen.getByRole('button', { name: 'save' })).toBeEnabled();
  });

  it('sin owner ni datos: campos vacíos, rubro libre como opción y guardando', () => {
    setState({}, true);
    render(
      <OwnerProfileDialog
        profile={{
          ...profile,
          organization: { ...profile.organization, industry: 'Ferretería', business_name: null, tax_id: null },
          branchPhone: null,
          owner: null,
          address: null,
          crm: { account_manager: null, internal_notes: null },
        }}
      />,
    );
    open();
    expect(screen.queryByLabelText('fields.first_name')).not.toBeInTheDocument();
    expect(screen.getByText('noOwner')).toBeInTheDocument();
    expect(screen.getByLabelText('fields.industry')).toHaveValue('Ferretería');
    expect(screen.getByLabelText('fields.contact_phone')).toHaveValue('');
    expect(screen.getByLabelText('fields.street')).toHaveValue('');
    expect(screen.getByLabelText('fields.internal_notes')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'saving' })).toBeDisabled();
  });

  it('sin rubro', () => {
    setState({});
    render(<OwnerProfileDialog profile={{ ...profile, organization: { ...profile.organization, industry: null } }} />);
    open();
    expect(screen.getByLabelText('fields.industry')).toHaveValue('');
  });

  it('envía el form sin resetearlo', () => {
    setState({});
    render(<OwnerProfileDialog profile={profile} />);
    open();
    fireEvent.submit(screen.getByRole('button', { name: 'save' }).closest('form')!);
    expect(formAction).toHaveBeenCalledWith(expect.any(FormData));
    const fd = formAction.mock.calls[0][0] as FormData;
    expect(fd.get('organization_id')).toBe('4');
    expect(fd.get('owner_id')).toBe('9');
  });

  it('éxito: toast y cierra', () => {
    setState({ status: 'success', message: 'ok' });
    render(<OwnerProfileDialog profile={profile} />);
    expect(toast.success).toHaveBeenCalledWith('ok');
    expect(screen.queryByLabelText('fields.name')).not.toBeInTheDocument();
  });

  it.each([['boom', 'boom'], ['', 'invalid']])('error "%s": toast', (message, shown) => {
    setState({ status: 'error', message });
    render(<OwnerProfileDialog profile={profile} />);
    expect(toast.error).toHaveBeenCalledWith(shown);
  });

  it('guardando no se cierra (un save viejo no cierra una edición nueva)', () => {
    setState({}, true);
    render(<OwnerProfileDialog profile={profile} />);
    open();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.getByLabelText('fields.name')).toBeInTheDocument();
  });

  it('sin guardar, Escape cierra', () => {
    setState({});
    render(<OwnerProfileDialog profile={profile} />);
    open();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByLabelText('fields.name')).not.toBeInTheDocument();
  });
});
