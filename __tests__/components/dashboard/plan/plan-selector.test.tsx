import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { PlanSelector } from '@/components/dashboard/plan/plan-selector';
import { usePlanUsage } from '@/components/providers/plan-usage-provider';

// Stable next-intl mock: return the SAME translator instance across renders so
// the mount-once subscription-verification effect (deps: [invalidate, tSettings])
// does not spuriously re-run and cancel itself mid-flight.
jest.mock('next-intl', () => {
  const t = (key: string) => key;
  (t as unknown as { rich: unknown }).rich = (key: string) => key;
  (t as unknown as { raw: unknown }).raw = () => ({});
  return {
    useTranslations: () => t,
    useLocale: () => 'es',
  };
});

// Mock PlanUsageSummary to avoid deep dependency
jest.mock('@/components/dashboard/plan/plan-usage-summary', () => ({
  PlanUsageSummary: () => <div data-testid="usage-summary">Usage Summary</div>,
}));

jest.mock('@/actions/dashboard/subscription/verify-subscription', () => ({
  verifySubscriptionAction: jest.fn().mockResolvedValue({ status: 'authorized', plan: 'advance' }),
}));

jest.mock('@/actions/dashboard/subscription/cancel-subscription', () => ({
  cancelSubscriptionAction: jest.fn().mockResolvedValue({ success: true, preapprovalId: 'pa_123' }),
}));

jest.mock('@/lib/supabase/client', () => ({
  createClient: jest.fn(() => ({
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { email: 'owner@test.com' } } }),
    },
  })),
}));

jest.mock('@/actions/dashboard/usage/actions', () => ({
  getAllPlanLimitsAction: jest.fn().mockResolvedValue({
    trial: { beneficiaries: 100, push_notifications_monthly: 200, cashiers: 1, branches: 1, collaborators: 0, redeemable_products: 2, campaigns: 0 },
    advance: { beneficiaries: 1000, push_notifications_monthly: 2000, cashiers: 10, branches: 10, collaborators: 1, redeemable_products: 6, campaigns: 0 },
    pro: { beneficiaries: -1, push_notifications_monthly: 5000, cashiers: 50, branches: 50, collaborators: -1, redeemable_products: 20, campaigns: 1, white_label: 1 },
    enterprise: { beneficiaries: -1, push_notifications_monthly: 10000, cashiers: -1, branches: -1, collaborators: -1, redeemable_products: -1, campaigns: 1 },
  }),
}));

// Mock @/components/ui/dialog. The backdrop drives onOpenChange(false); clicks
// inside the content stopPropagation so buttons can fire without closing.
jest.mock('@/components/ui/dialog', () => ({
  Dialog: ({ open, onOpenChange, children }: { open: boolean; onOpenChange?: (open: boolean) => void; children: React.ReactNode }) =>
    open ? (
      <div data-testid="dialog-backdrop" onClick={() => onOpenChange?.(false)}>
        <div data-testid="dialog" onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      </div>
    ) : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const { toast } = require('sonner');

describe('PlanSelector', () => {
  const mockSummary = {
    plan: 'trial',
    features: [
      {
        feature: 'beneficiaries',
        limit_value: 100,
        current_usage: 50,
        usage_percentage: 50,
        is_at_limit: false,
        should_warn: false,
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (global.fetch as jest.Mock).mockReset();
    const { cancelSubscriptionAction } = require('@/actions/dashboard/subscription/cancel-subscription');
    (cancelSubscriptionAction as jest.Mock).mockResolvedValue({ success: true, preapprovalId: 'pa_123' });
  });

  it('shows loading spinner when fetching', () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: null,
      isLoading: true,
    });

    const { container } = render(<PlanSelector />);
    expect(container.querySelector('.animate-spin')).toBeInTheDocument();
  });

  it('renders plan cards when loaded', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });
    expect(screen.getByText('trialPlan')).toBeInTheDocument();
    expect(screen.getByText('advancePlan')).toBeInTheDocument();
    expect(screen.getByText('proPlan')).toBeInTheDocument();
    // Enterprise se vende por contacto: no tiene tarjeta.
    expect(screen.queryByText('enterprisePlan')).not.toBeInTheDocument();
  });

  it('shows the discounted price with the struck list price while the promo lasts', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: { ...mockSummary, promo_ends_at: '2999-01-01T00:00:00Z' },
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });
    expect(screen.getByText('$12.499')).toBeInTheDocument();
    expect(screen.getByText('$24.999')).toHaveClass('line-through');
    expect(screen.getAllByText('discountBadge')).toHaveLength(2);
    // Etiqueta en la columna + sr-only en las 3 tarjetas + el resaltado con nombre en Pro.
    expect(screen.getAllByText('features.white_label')).toHaveLength(5);
  });

  it('shows the list price without the promo badge once the org promo expired', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: { ...mockSummary, promo_ends_at: '2020-01-01T00:00:00Z' },
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });
    expect(screen.getByText('$24.999')).not.toHaveClass('line-through');
    expect(screen.getByText('$62.400')).toBeInTheDocument();
    expect(screen.queryByText('$12.499')).not.toBeInTheDocument();
    expect(screen.queryByText('discountBadge')).not.toBeInTheDocument();
    expect(screen.getByText('freePriceLabel')).toBeInTheDocument();
  });

  it('routes an enterprise org back through sales to change plan', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: { ...mockSummary, plan: 'enterprise' },
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });
    fireEvent.click(screen.getByRole('button', { name: 'cta.pro' }));

    expect(screen.getByText('contactSales')).toBeInTheDocument();
    expect(screen.queryByText(/upgradeTo/)).not.toBeInTheDocument();
  });

  it('shows current plan badge on active plan', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });
    // Multiple elements may have 'currentPlan' text (badge + selected indicator)
    const elements = screen.getAllByText('currentPlan');
    expect(elements.length).toBeGreaterThan(0);
  });

  it('allows selecting a different plan', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });

    // Click the advance plan
    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));

    // Should show upgrade button for the newly selected plan (upgrade from trial to advance)
    expect(screen.getByText(/upgradeTo/)).toBeInTheDocument();
  });

  it('renders usage summary component', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });
    expect(screen.getByTestId('usage-summary')).toBeInTheDocument();
  });

  it('shows upgrade button when selecting a higher plan', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });

    // Select advance plan (upgrade from trial)
    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));

    expect(screen.getByText(/upgradeTo/)).toBeInTheDocument();
  });

  it('plan cards render as native <button> elements', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });

    const advanceCard = screen.getByRole('button', { name: 'cta.advance' });
    expect(advanceCard).not.toBeNull();
    expect(advanceCard?.getAttribute('type')).toBe('button');
  });

  it('shows cancel button when selecting trial from advance', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: { ...mockSummary, plan: 'advance' },
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });

    // Select trial plan (downgrade from advance)
    fireEvent.click(screen.getByRole('button', { name: 'cta.trial' }));

    expect(screen.getByText('cancelSubscription')).toBeInTheDocument();
  });

  it('shows available plans heading', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });
    expect(screen.getByText('availablePlans')).toBeInTheDocument();
  });

  it('does nothing when clicking upgrade with no selection change', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });

    // Trial is already selected (current plan), no upgrade button should be shown
    // isChangingPlan is false, so the button section should not be rendered
    expect(screen.queryByText(/upgradeTo/)).not.toBeInTheDocument();
  });

  it('calls fetch and redirects on successful paid plan upgrade', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ initPoint: 'https://mp.com/pay', preapprovalId: 'pre-123' }),
    });

    await act(async () => { render(<PlanSelector />); });

    // Select advance plan (upgrade from trial)
    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));

    const upgradeButton = screen.getByText(/upgradeTo/);
    await act(async () => {
      fireEvent.click(upgradeButton);
    });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/mercadopago/create-subscription', expect.objectContaining({
        method: 'POST',
      }));
    });
  });

  it('sends the coupon code typed at checkout', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({ summary: mockSummary, isLoading: false });
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ initPoint: 'https://mp.com/pay', preapprovalId: 'pre-123' }),
    });

    await act(async () => { render(<PlanSelector />); });
    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));
    fireEvent.change(screen.getByLabelText('couponLabel'), { target: { value: 'puntos2027' } });
    await act(async () => { fireEvent.click(screen.getByText(/upgradeTo/)); });

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body).couponCode).toBe('PUNTOS2027');
  });

  it('shows error toast when fetch fails', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: 'Payment failed' }),
    });

    await act(async () => { render(<PlanSelector />); });

    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));

    const upgradeButton = screen.getByText(/upgradeTo/);
    await act(async () => {
      fireEvent.click(upgradeButton);
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Payment failed');
    });
  });

  it('shows fallback error toast when fetch fails without an error body', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({}),
    });

    await act(async () => { render(<PlanSelector />); });

    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));

    const upgradeButton = screen.getByText(/upgradeTo/);
    await act(async () => {
      fireEvent.click(upgradeButton);
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('paymentInitError');
    });
  });

  it('shows error toast when fetch throws an exception', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    (global.fetch as jest.Mock).mockRejectedValue(new Error('Network error'));

    await act(async () => { render(<PlanSelector />); });

    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));

    const upgradeButton = screen.getByText(/upgradeTo/);
    await act(async () => {
      fireEvent.click(upgradeButton);
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Network error');
    });
  });

  it('shows generic error toast when non-Error is thrown', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    (global.fetch as jest.Mock).mockRejectedValue('unknown');

    await act(async () => { render(<PlanSelector />); });

    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));

    const upgradeButton = screen.getByText(/upgradeTo/);
    await act(async () => {
      fireEvent.click(upgradeButton);
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('paymentError');
    });
  });

  it('shows cancel button when selecting trial from a paid plan', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: { ...mockSummary, plan: 'pro' },
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });

    // Select trial plan (downgrade from pro) - trial is not paid
    fireEvent.click(screen.getByRole('button', { name: 'cta.trial' }));

    expect(screen.getByText('cancelSubscription')).toBeInTheDocument();
  });


  it('shows upgrade button for pro plan from advance', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: { ...mockSummary, plan: 'advance' },
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });

    fireEvent.click(screen.getByRole('button', { name: 'cta.pro' }));

    expect(screen.getByText(/upgradeTo/)).toBeInTheDocument();
  });

  it('shows switch-to-advance button when selecting advance from pro', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: { ...mockSummary, plan: 'pro' },
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });
    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));
    expect(screen.getByText(/switchToPlan/)).toBeInTheDocument();
  });

  it('verifies subscription when preapproval_id is in search params (authorized)', async () => {
    window.history.replaceState(null, '', '/dashboard/settings/plan?preapproval_id=test-123');
    const { verifySubscriptionAction } = require('@/actions/dashboard/subscription/verify-subscription');
    (verifySubscriptionAction as jest.Mock).mockResolvedValue({ status: 'authorized', plan: 'pro' });

    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
      invalidate: jest.fn(),
    });

    const refresh = jest.fn();
    const { useRouter } = require('next/navigation');
    (useRouter as jest.Mock).mockReturnValue({ refresh });

    await act(async () => { render(<PlanSelector />); });

    await waitFor(() => {
      expect(verifySubscriptionAction).toHaveBeenCalledWith('test-123');
      expect(toast.success).toHaveBeenCalledWith('planUpgraded');
      expect(refresh).toHaveBeenCalled();
    });

    window.history.replaceState(null, '', '/');
  });

  it('shows pending toast when subscription status is pending', async () => {
    window.history.replaceState(null, '', '/dashboard/settings/plan?preapproval_id=test-456');
    const { verifySubscriptionAction } = require('@/actions/dashboard/subscription/verify-subscription');
    (verifySubscriptionAction as jest.Mock).mockResolvedValue({ status: 'pending' });

    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
      invalidate: jest.fn(),
    });

    await act(async () => { render(<PlanSelector />); });

    await waitFor(() => {
      expect(toast.info).toHaveBeenCalledWith('paymentPending');
    });

    window.history.replaceState(null, '', '/');
  });

  it('handles verify subscription error silently', async () => {
    window.history.replaceState(null, '', '/dashboard/settings/plan?preapproval_id=test-789');
    const { verifySubscriptionAction } = require('@/actions/dashboard/subscription/verify-subscription');
    (verifySubscriptionAction as jest.Mock).mockRejectedValue(new Error('Network error'));

    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
      invalidate: jest.fn(),
    });

    await act(async () => { render(<PlanSelector />); });

    await waitFor(() => {
      expect(verifySubscriptionAction).toHaveBeenCalledWith('test-789');
    });

    // Should not throw, error is silently caught
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();

    window.history.replaceState(null, '', '/');
  });

  it('skips the post-await state update when unmounted before verify resolves', async () => {
    window.history.replaceState(null, '', '/dashboard/settings/plan?preapproval_id=test-cancel');
    const { verifySubscriptionAction } = require('@/actions/dashboard/subscription/verify-subscription');

    let resolveVerify: (value: { status: string }) => void = () => {};
    (verifySubscriptionAction as jest.Mock).mockReturnValue(
      new Promise<{ status: string }>((resolve) => {
        resolveVerify = resolve;
      })
    );

    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
      invalidate: jest.fn(),
    });

    let unmount: () => void = () => {};
    await act(async () => {
      ({ unmount } = render(<PlanSelector />));
    });

    await waitFor(() => expect(verifySubscriptionAction).toHaveBeenCalledWith('test-cancel'));

    // Unmount while verification is still pending; the cleanup flips the flag so
    // the post-await setState + history mutation are skipped.
    act(() => { unmount(); });
    await act(async () => {
      resolveVerify({ status: 'authorized' });
    });

    window.history.replaceState(null, '', '/');
  });

  it('shows error when initPoint is missing from response', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ preapprovalId: 'pre-123' }), // no initPoint
    });

    await act(async () => { render(<PlanSelector />); });

    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));

    const upgradeButton = screen.getByText(/upgradeTo/);
    await act(async () => {
      fireEvent.click(upgradeButton);
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('paymentInitError');
    });
  });

  it('shows error toast when the payer email is invalid', async () => {
    (usePlanUsage as jest.Mock).mockReturnValue({
      summary: mockSummary,
      isLoading: false,
    });

    await act(async () => { render(<PlanSelector />); });

    // Select advance plan (upgrade from trial) to reveal the payer email input
    fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));

    // Type an invalid email into the payer email field
    fireEvent.change(screen.getByLabelText('payerEmailLabel'), {
      target: { value: 'not-an-email' },
    });

    const upgradeButton = screen.getByText(/upgradeTo/);
    await act(async () => {
      fireEvent.click(upgradeButton);
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('payerEmailInvalid');
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  describe('cancel flow', () => {
    const invalidate = jest.fn();

    beforeEach(() => {
      invalidate.mockClear();
      (usePlanUsage as jest.Mock).mockReturnValue({
        summary: { ...mockSummary, plan: 'advance' },
        isLoading: false,
        invalidate,
      });
    });

    it('opens cancel confirmation dialog when cancel button is clicked', async () => {
      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.trial' }));
      await act(async () => {
        fireEvent.click(screen.getByText('cancelSubscription'));
      });

      expect(screen.getByText('cancelConfirmTitle')).toBeInTheDocument();
      expect(screen.getByText('cancelConfirmDescription')).toBeInTheDocument();
      expect(screen.getByText('confirmCancel')).toBeInTheDocument();
    });

    it('cancels the subscription on confirmation', async () => {
      const { cancelSubscriptionAction } = require('@/actions/dashboard/subscription/cancel-subscription');

      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.trial' }));
      await act(async () => {
        fireEvent.click(screen.getByText('cancelSubscription'));
      });

      await act(async () => {
        fireEvent.click(screen.getByText('confirmCancel'));
      });

      await waitFor(() => {
        expect(cancelSubscriptionAction).toHaveBeenCalled();
        expect(toast.success).toHaveBeenCalledWith('cancelSuccess');
        expect(invalidate).toHaveBeenCalled();
      });
    });

    it('shows error toast when cancel action returns error', async () => {
      const { cancelSubscriptionAction } = require('@/actions/dashboard/subscription/cancel-subscription');
      (cancelSubscriptionAction as jest.Mock).mockResolvedValueOnce({ error: 'cannot cancel' });

      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.trial' }));
      await act(async () => {
        fireEvent.click(screen.getByText('cancelSubscription'));
      });

      await act(async () => {
        fireEvent.click(screen.getByText('confirmCancel'));
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('cannot cancel');
      });
      expect(invalidate).not.toHaveBeenCalled();
    });

    it('shows generic cancel error toast when cancel action throws', async () => {
      const { cancelSubscriptionAction } = require('@/actions/dashboard/subscription/cancel-subscription');
      (cancelSubscriptionAction as jest.Mock).mockRejectedValueOnce(new Error('boom'));

      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.trial' }));
      await act(async () => {
        fireEvent.click(screen.getByText('cancelSubscription'));
      });

      await act(async () => {
        fireEvent.click(screen.getByText('confirmCancel'));
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('cancelError');
      });
    });

    it('shows the loading label while the cancel request is in flight', async () => {
      const { cancelSubscriptionAction } = require('@/actions/dashboard/subscription/cancel-subscription');
      let resolveCancel: (value: { success: true }) => void = () => {};
      (cancelSubscriptionAction as jest.Mock).mockReturnValueOnce(
        new Promise<{ success: true }>((res) => { resolveCancel = res; })
      );

      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.trial' }));
      await act(async () => {
        fireEvent.click(screen.getByText('cancelSubscription'));
      });

      await act(async () => {
        fireEvent.click(screen.getByText('confirmCancel'));
      });

      expect(screen.getByText('cancelling')).toBeInTheDocument();

      await act(async () => {
        resolveCancel({ success: true });
      });
    });

    it('closes the dialog when onOpenChange is triggered (not loading)', async () => {
      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.trial' }));
      await act(async () => {
        fireEvent.click(screen.getByText('cancelSubscription'));
      });

      expect(screen.getByTestId('dialog-backdrop')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByTestId('dialog-backdrop'));
      });

      expect(screen.queryByTestId('dialog-backdrop')).not.toBeInTheDocument();
    });

    it('keeps the dialog open when onOpenChange fires while loading', async () => {
      const { cancelSubscriptionAction } = require('@/actions/dashboard/subscription/cancel-subscription');
      (cancelSubscriptionAction as jest.Mock).mockReturnValueOnce(
        new Promise(() => {}) // never resolves
      );

      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.trial' }));
      await act(async () => {
        fireEvent.click(screen.getByText('cancelSubscription'));
      });

      await act(async () => {
        fireEvent.click(screen.getByText('confirmCancel'));
      });

      // Now loading is true; clicking the backdrop should NOT close
      await act(async () => {
        fireEvent.click(screen.getByTestId('dialog-backdrop'));
      });

      expect(screen.getByTestId('dialog-backdrop')).toBeInTheDocument();
    });

    it('closes the dialog when the "keep current plan" button is clicked', async () => {
      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.trial' }));
      await act(async () => {
        fireEvent.click(screen.getByText('cancelSubscription'));
      });

      await act(async () => {
        fireEvent.click(screen.getByText('keepSubscription'));
      });

      expect(screen.queryByTestId('dialog')).not.toBeInTheDocument();
    });
  });

  describe('switch flow (pro → advance)', () => {
    const invalidate = jest.fn();

    beforeEach(() => {
      invalidate.mockClear();
      (usePlanUsage as jest.Mock).mockReturnValue({
        summary: { ...mockSummary, plan: 'pro' },
        isLoading: false,
        invalidate,
      });
    });

    it('opens switch confirmation dialog when switch button is clicked', async () => {
      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));
      await act(async () => {
        fireEvent.click(screen.getByText(/switchToPlan/));
      });

      expect(screen.getByText(/switchConfirmTitle/)).toBeInTheDocument();
      expect(screen.getByText(/switchConfirmDescription/)).toBeInTheDocument();
      expect(screen.getByText('confirmSwitch')).toBeInTheDocument();
    });

    it('redirects to MercadoPago WITHOUT cancelling the current plan', async () => {
      // Regression: cancelling first left Pro orgs on trial when they backed out of MP.
      const { cancelSubscriptionAction } = require('@/actions/dashboard/subscription/cancel-subscription');

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ initPoint: 'https://mp.com/pay' }),
      });

      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));
      await act(async () => {
        fireEvent.click(screen.getByText(/switchToPlan/));
      });

      await act(async () => {
        fireEvent.click(screen.getByText('confirmSwitch'));
      });

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith('/api/mercadopago/create-subscription', expect.objectContaining({
          method: 'POST',
        }));
      });
      expect(cancelSubscriptionAction).not.toHaveBeenCalled();
    });

    it('shows error toast when MercadoPago fetch throws an Error', async () => {
      (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('Network down'));

      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));
      await act(async () => {
        fireEvent.click(screen.getByText(/switchToPlan/));
      });

      await act(async () => {
        fireEvent.click(screen.getByText('confirmSwitch'));
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Network down');
      });
    });

    it('shows generic paymentError toast when MercadoPago fetch throws a non-Error', async () => {
      (global.fetch as jest.Mock).mockRejectedValueOnce('plain string');

      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));
      await act(async () => {
        fireEvent.click(screen.getByText(/switchToPlan/));
      });

      await act(async () => {
        fireEvent.click(screen.getByText('confirmSwitch'));
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('paymentError');
      });
    });

    it('shows the switching loading label while the request is in flight', async () => {
      (global.fetch as jest.Mock).mockReturnValueOnce(new Promise(() => {}));

      await act(async () => { render(<PlanSelector />); });

      fireEvent.click(screen.getByRole('button', { name: 'cta.advance' }));
      await act(async () => {
        fireEvent.click(screen.getByText(/switchToPlan/));
      });

      await act(async () => {
        fireEvent.click(screen.getByText('confirmSwitch'));
      });

      expect(screen.getByText('switchingPlan')).toBeInTheDocument();
    });
  });
});
