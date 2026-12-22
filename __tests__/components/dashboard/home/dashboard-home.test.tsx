import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

import { Clubi } from '@/components/dashboard/home/clubi';
import { GiftIllustration } from '@/components/dashboard/home/gift-illustration';
import { HelpCard } from '@/components/dashboard/home/help-card';
import { QuickActions } from '@/components/dashboard/home/quick-actions';
import { QuickSummary } from '@/components/dashboard/home/quick-summary';
import { OwnersByPlan } from '@/components/dashboard/home/owners-by-plan';
import { ClubStatus } from '@/components/dashboard/home/club-status';
import { GrowthIndicators } from '@/components/dashboard/home/growth-indicators';
import { DashboardHero } from '@/components/dashboard/home/dashboard-hero';
import { START_TOUR_EVENT } from '@/components/dashboard/tour/dashboard-tour';

const replace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, href, scroll: _scroll, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

jest.mock('@/components/dashboard/tour/dashboard-tour', () => ({
  START_TOUR_EVENT: 'puntosclub:start-tour',
}));

jest.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: any) => (
    <div>
      <button data-testid="range-change" onClick={() => onValueChange('12')} />
      <span data-testid="range-value">{value}</span>
      {children}
    </div>
  ),
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ children }: any) => <div>{children}</div>,
  SelectTrigger: ({ children }: any) => <div>{children}</div>,
  SelectValue: () => <span />,
}));

describe('GiftIllustration', () => {
  it('renders an inline svg', () => {
    const { container } = render(<GiftIllustration className="h-10" />);
    expect(container.querySelector('svg')).toHaveClass('h-10');
  });
});

describe('Clubi', () => {
  it('renders the mascot png', () => {
    const { container } = render(<Clubi />);
    expect(container.querySelector('img')?.getAttribute('src')).toContain('clubi-v2.png');
  });

  it('forwards the class', () => {
    const { container } = render(<Clubi className="w-8" />);
    expect(container.querySelector('img')).toHaveClass('w-8', 'object-contain');
  });
});

describe('DashboardHero', () => {
  it('greets the user and pushes the chosen range into the query string', () => {
    // El handler lee la URL de window.location, no de useSearchParams.
    window.history.replaceState({}, '', '/dashboard?foo=bar');
    render(
      <DashboardHero firstName="Carlos" organizationName="One Store" range={6} />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId('range-value')).toHaveTextContent('6');

    fireEvent.click(screen.getByTestId('range-change'));
    expect(replace).toHaveBeenCalledWith('/dashboard?foo=bar&range=12');
  });
});

describe('QuickActions', () => {
  it('links to the four shortcuts from the design', async () => {
    render(await QuickActions());
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/dashboard/purchase/create',
      '/dashboard/product/create',
      '/dashboard/qr',
      '/dashboard/redemption',
    ]);
  });
});

describe('QuickSummary', () => {
  it('formats point rows with a pts suffix and plain counts without it', async () => {
    render(
      await QuickSummary({
        months: 6,
        data: {
          availablePoints: 14500,
          pointsGranted: 23500,
          pointsRedeemed: 9000,
          totalBeneficiaries: 4,
          activeBeneficiaries: 3,
        },
      }),
    );
    expect(screen.getByText('14.500 pts')).toBeInTheDocument();
    expect(screen.getByText('23.500 pts')).toBeInTheDocument();
    expect(screen.getByText('9.000 pts')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });
});

describe('OwnersByPlan', () => {
  it('shows the total, each plan share and the owners above trial', async () => {
    render(await OwnersByPlan({ data: { trial: 100, advance: 35, pro: 15, enterprise: 0 } }));
    expect(screen.getByText('150')).toBeInTheDocument();
    expect(screen.getByText('66,7%')).toBeInTheDocument();
    expect(screen.getByText('23,3%')).toBeInTheDocument();
    expect(screen.getByText('10%')).toBeInTheDocument();
    expect(screen.getByText('50')).toBeInTheDocument();
  });

  it('renders 0% everywhere when there are no owners', async () => {
    render(await OwnersByPlan({ data: { trial: 0, advance: 0, pro: 0, enterprise: 0 } }));
    expect(screen.getAllByText('0%')).toHaveLength(4);
  });
});

describe('ClubStatus', () => {
  it('renders the eight indicators with the owners total first', async () => {
    const { container } = render(
      await ClubStatus({
        owners: 12,
        data: { published: 4, unpublished: 11, active: 6, inactive: 9, blocked: 8, churned: 0, newOwners: 5 },
      }),
    );
    expect(container.querySelectorAll('dt')).toHaveLength(8);
    expect(container.querySelector('dd')).toHaveTextContent('12');
    expect(screen.getByText('11')).toBeInTheDocument();
  });
});

describe('GrowthIndicators', () => {
  const data = {
    beneficiaries_total: 71, beneficiaries_new: 10, beneficiaries_active: 33, purchases: 47,
    redemptions: 4, mrr: 12499, subscriptions_new: 2, subscriptions_cancelled: 1,
  };

  it('renders the eight indicators, MRR as currency, and marks the active preset', async () => {
    const { container } = render(
      await GrowthIndicators({ data, range: 6, period: { period: '7d', from: '2026-12-16', to: '2026-12-22' } }),
    );
    expect(container.querySelectorAll('dt')).toHaveLength(8);
    expect(screen.getByText(/12\.499/)).toBeInTheDocument();
    const current = container.querySelector('[aria-current="true"]');
    expect(current).toHaveAttribute('href', '?range=6&growth=7d');
    expect(container.querySelector('input[name="from"]')).toHaveValue('2026-12-16');
  });

  it('highlights the custom form when the period is custom', async () => {
    const { container } = render(
      await GrowthIndicators({ data, range: 3, period: { period: 'custom', from: '2026-01-01', to: '2026-01-31' } }),
    );
    expect(container.querySelector('[aria-current="true"]')).toBeNull();
    expect(container.querySelector('form')).toHaveClass('bg-muted/50');
    expect(container.querySelector('input[name="range"]')).toHaveValue('3');
  });
});

describe('HelpCard', () => {
  it('dispatches the start-tour event when the CTA is pressed', () => {
    const listener = jest.fn();
    window.addEventListener(START_TOUR_EVENT, listener);
    render(<HelpCard />);
    fireEvent.click(screen.getByRole('button'));
    expect(listener).toHaveBeenCalled();
    window.removeEventListener(START_TOUR_EVENT, listener);
  });
});
