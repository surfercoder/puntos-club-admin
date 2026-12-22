import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { toast } from 'sonner';

import { OpportunityForm } from '@/components/dashboard/opportunity/opportunity-form';
import type { Opportunity } from '@/types/opportunity';

jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/actions/dashboard/opportunity/actions', () => ({ updateOpportunityAction: jest.fn() }));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useActionState: jest.fn(),
}));

const setState = (state: object, pending = false) =>
  (React.useActionState as jest.Mock).mockReturnValue([{ status: '', message: '', fieldErrors: {}, ...state }, jest.fn(), pending]);

const opp = {
  id: 7,
  status: 'following',
  assigned_to: 'Agustín',
  last_contact_at: '2026-12-20',
  next_follow_up_at: null,
  notes: null,
} as Opportunity;

describe('OpportunityForm', () => {
  beforeEach(() => jest.clearAllMocks());

  it('precarga el seguimiento actual', () => {
    setState({});
    const { container } = render(<OpportunityForm opportunity={opp} />);
    expect(container.querySelector('input[name="id"]')).toHaveValue('7');
    expect(screen.getByLabelText('fields.status')).toHaveValue('following');
    expect(screen.getAllByRole('option')).toHaveLength(5);
    expect(screen.getByLabelText('fields.assignedTo')).toHaveValue('Agustín');
    expect(screen.getByLabelText('fields.lastContactAt')).toHaveValue('2026-12-20');
    expect(screen.getByLabelText('fields.nextFollowUpAt')).toHaveValue('');
    expect(screen.getByLabelText('fields.notes')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'save' })).toBeEnabled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('campos vacios y guardando', () => {
    setState({}, true);
    render(<OpportunityForm opportunity={{ ...opp, assigned_to: null, last_contact_at: null, notes: 'x' }} />);
    expect(screen.getByLabelText('fields.assignedTo')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'saving' })).toBeDisabled();
  });

  it('manda lo escrito sin resetear el form (si falla, el admin no lo pierde)', () => {
    const action = jest.fn();
    (React.useActionState as jest.Mock).mockReturnValue([{ status: '', message: '', fieldErrors: {} }, action, false]);
    render(<OpportunityForm opportunity={opp} />);
    const notes = screen.getByLabelText('fields.notes');
    fireEvent.change(notes, { target: { value: 'llamar el lunes' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect((action.mock.calls[0][0] as FormData).get('notes')).toBe('llamar el lunes');
    expect(notes).toHaveValue('llamar el lunes');
  });

  it('avisa el exito', () => {
    setState({ status: 'success', message: 'ok' });
    render(<OpportunityForm opportunity={opp} />);
    expect(toast.success).toHaveBeenCalledWith('ok');
  });

  it('avisa el error, y uno de validacion sin mensaje tambien', () => {
    setState({ status: 'error', message: 'mal' });
    const { rerender } = render(<OpportunityForm opportunity={opp} />);
    expect(toast.error).toHaveBeenCalledWith('mal');

    setState({ status: 'error', message: '', fieldErrors: { notes: ['notesTooLong'] } });
    rerender(<OpportunityForm opportunity={opp} />);
    expect(toast.error).toHaveBeenLastCalledWith('invalid');
    expect(screen.getByText('notesTooLong')).toBeInTheDocument();
  });
});
