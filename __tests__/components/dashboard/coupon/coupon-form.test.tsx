import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';

import { CouponForm, DeleteCouponButton } from '@/components/dashboard/coupon/coupon-form';

const mockCreate = jest.fn();
const mockDelete = jest.fn();
jest.mock('@/actions/dashboard/coupon/actions', () => ({
  createCoupon: (i: unknown) => mockCreate(i),
  deleteCoupon: (id: number) => mockDelete(id),
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('@/components/dashboard/shared/confirm-delete-dialog', () => ({
  ConfirmDeleteDialog: ({ trigger, onConfirm }: { trigger: React.ReactNode; onConfirm: () => void }) => (
    <div>{trigger}<button onClick={onConfirm}>confirm</button></div>
  ),
}));

function fill() {
  fireEvent.change(screen.getByLabelText('fields.code'), { target: { value: 'P27' } });
  fireEvent.change(screen.getByLabelText('fields.percentOff'), { target: { value: '20' } });
  fireEvent.change(screen.getByLabelText('fields.discountMonths'), { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('fields.startsOn'), { target: { value: '2026-12-01' } });
  fireEvent.change(screen.getByLabelText('fields.endsOn'), { target: { value: '2026-12-31' } });
  fireEvent.submit(screen.getByRole('button', { name: 'createButton' }).closest('form')!);
}

describe('CouponForm', () => {
  beforeEach(() => jest.clearAllMocks());

  it('sends every field with both plans checked by default', async () => {
    mockCreate.mockResolvedValue({});
    render(<CouponForm />);
    fill();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('created'));
    expect(mockCreate).toHaveBeenCalledWith({
      code: 'P27', percent_off: '20', discount_months: '3',
      starts_on: '2026-12-01', ends_on: '2026-12-31', plans: ['advance', 'pro'],
    });
  });

  it('toasts when the request itself fails', async () => {
    mockCreate.mockRejectedValue(new Error('network'));
    render(<CouponForm />);
    fill();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('requestFailed'));
    expect(screen.getByRole('button', { name: 'createButton' })).not.toBeDisabled();
  });

  it('toasts the server error', async () => {
    mockCreate.mockResolvedValue({ error: 'dup' });
    render(<CouponForm />);
    fill();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('dup'));
  });
});

describe('DeleteCouponButton', () => {
  beforeEach(() => jest.clearAllMocks());

  it('deletes and toasts, or shows the error', async () => {
    mockDelete.mockResolvedValueOnce({});
    render(<DeleteCouponButton id={9} code="P27" />);
    fireEvent.click(screen.getByText('confirm'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('deleted'));
    expect(mockDelete).toHaveBeenCalledWith(9);

    mockDelete.mockResolvedValueOnce({ error: 'in use' });
    fireEvent.click(screen.getByText('confirm'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('in use'));

    mockDelete.mockRejectedValueOnce(new Error('network'));
    fireEvent.click(screen.getByText('confirm'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('requestFailed'));
  });
});
