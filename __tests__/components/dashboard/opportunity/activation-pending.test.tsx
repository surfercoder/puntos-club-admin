import { render, screen } from '@testing-library/react';
import { getTranslations } from 'next-intl/server';

import { ActivationPending } from '@/components/dashboard/opportunity/activation-pending';

const mockRpc = jest.fn();
jest.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mockRpc }) }));

const steps = (over: Record<string, boolean>) => ({ rewards: true, mother_rule: true, branch: true, cashier: true, ...over });

describe('ActivationPending', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-22T15:00:00Z'));
    (getTranslations as jest.Mock).mockResolvedValue((key: string, params?: Record<string, unknown>) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    );
  });
  afterEach(() => jest.useRealTimers());

  it('checklist entero con 2+ pendientes; con 1 solo, el pendiente y "los demás completos"', async () => {
    mockRpc.mockResolvedValue({
      data: [
        { organization_id: 13, name: 'Café Central', plan: 'trial', logo_url: null, creation_date: '2026-12-17', steps: steps({ mother_rule: false, cashier: false }) },
        { organization_id: 14, name: 'Magnolia', plan: 'pro', logo_url: 'https://x/logo.png', creation_date: '2026-12-10', steps: steps({ rewards: false }) },
      ],
      error: null,
    });
    const { container } = render((await ActivationPending())!);

    expect(mockRpc).toHaveBeenCalledWith('activation_pending');
    const [cafe, magnolia] = screen.getAllByRole('article');
    expect(cafe).toHaveTextContent('50%');
    expect(cafe).toHaveTextContent('activationPending.registered {"days":5}');
    expect(cafe.querySelectorAll('li')).toHaveLength(4);
    expect(cafe).toHaveTextContent('activationPending.steps.rewards.done');
    expect(cafe).toHaveTextContent('activationPending.steps.cashier.pending');
    expect(cafe).not.toHaveTextContent('restDone');

    expect(magnolia).toHaveTextContent('75%');
    expect(magnolia.querySelectorAll('li')).toHaveLength(1);
    expect(magnolia).toHaveTextContent('activationPending.steps.rewards.pending');
    expect(magnolia).toHaveTextContent('activationPending.restDone');
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://x/logo.png');

    expect(screen.getAllByRole('link', { name: /contact/ })[0]).toHaveAttribute('href', '/dashboard/messages?org=13');
    expect(screen.getAllByRole('link', { name: /enter/ })[1]).toHaveAttribute('href', '/dashboard/organization/14');
    expect(screen.getAllByRole('progressbar')[0]).toHaveAttribute('aria-valuenow', '50');
  });

  it('sin pendientes (o si falla la RPC) no muestra nada', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockRpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    expect(await ActivationPending()).toBeNull();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
