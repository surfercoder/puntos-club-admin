import { render, screen } from '@testing-library/react';
import { getTranslations } from 'next-intl/server';

import { OpportunityCard } from '@/components/dashboard/opportunity/opportunity-card';
import type { Opportunity } from '@/types/opportunity';

jest.mock('@/components/dashboard/opportunity/opportunity-form', () => ({
  OpportunityForm: () => <form data-testid="form" />,
}));

const base: Opportunity = {
  id: 1,
  organization_id: 4,
  category: 'growth',
  reason: 'near_plan_limit',
  detail: { features: [{ feature: 'redeemable_products', usage: 17, limit: 20 }] },
  status: 'contacted',
  assigned_to: 'Agustín',
  last_contact_at: '2026-12-22',
  next_follow_up_at: null,
  notes: 'Llamar el lunes',
  detected_at: '2026-12-22T02:00:00Z',
  organization: {
    name: 'Claro',
    plan: 'pro',
    contact_email: 'club@claro.test',
    contact_phone: '261 555',
    branch: [{ phone: '261 555' }, { phone: null }, { phone: '261 777' }],
  },
};

describe('OpportunityCard', () => {
  beforeEach(() => {
    (getTranslations as jest.Mock).mockResolvedValue(
      Object.assign((key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key), {
        has: () => true,
      }),
    );
  });

  it('muestra club, owner, motivo, contacto y seguimiento', async () => {
    render(
      await OpportunityCard({
        opportunity: base,
        owners: [{ organization_id: 4, first_name: 'Ana', last_name: 'Pérez', email: 'ana@claro.test' }],
        locale: 'es-AR',
      }),
    );
    expect(screen.getByRole('heading', { name: 'Claro' })).toBeInTheDocument();
    expect(screen.getByText('Ana Pérez')).toBeInTheDocument();
    expect(screen.getByText(/features.redeemable_products 17\/20/)).toBeInTheDocument();
    expect(screen.getByText('statuses.contacted.label')).toBeInTheDocument();
    expect(screen.getByText('plans.pro')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ana@claro.test' })).toHaveAttribute('href', 'mailto:ana@claro.test');
    expect(screen.getAllByRole('link', { name: /^261/ }).map((a) => a.textContent)).toEqual(['261 555', '261 777']);
    // detectada en hora de Argentina (21/12), fecha de contacto sin correrse (22/12)
    expect(screen.getByText('21/12/2026')).toBeInTheDocument();
    expect(screen.getByText('22/12/2026')).toBeInTheDocument();
    expect(screen.getByText('Llamar el lunes')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /message/ })).toHaveAttribute('href', '/dashboard/messages?org=4');
    expect(screen.getByTestId('form')).toBeInTheDocument();
  });

  it('sin owner, sin org ni datos de contacto', async () => {
    render(
      await OpportunityCard({
        opportunity: {
          ...base,
          reason: 'inactive',
          detail: { last_sale: '2026-11-01T15:00:00Z' },
          assigned_to: null,
          last_contact_at: null,
          notes: null,
          organization: null,
        },
        owners: [{ organization_id: 4, first_name: null, last_name: null, email: null }],
        locale: 'es-AR',
      }),
    );
    expect(screen.getByRole('heading', { name: '#4' })).toBeInTheDocument();
    expect(screen.getByText('noOwner')).toBeInTheDocument();
    expect(screen.getByText(/"date":"1\/11\/2026"/)).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(5);
  });

  it('baja utilización: última operación y caída de operaciones', async () => {
    render(
      await OpportunityCard({
        opportunity: {
          ...base,
          category: 'low_usage',
          reason: 'operations_drop',
          detail: { last_operation: '2026-11-01T15:00:00Z', beneficiaries: 7, current: 9, previous: 40 },
        },
        owners: [],
        locale: 'es-AR',
      }),
    );
    expect(
      screen.getByText(/"date":"1\/11\/2026","count":7,"current":9,"previous":40/),
    ).toBeInTheDocument();
  });

  it('motivo sin fecha ni detalle', async () => {
    render(
      await OpportunityCard({
        opportunity: { ...base, reason: 'payment_paused', detail: {}, organization: { ...base.organization!, branch: [] } },
        owners: [],
        locale: 'es-AR',
      }),
    );
    expect(screen.getByText(/reasons.payment_paused .*"sales":0,"date":""/)).toBeInTheDocument();
  });

  it('crecimiento: insignia, barras de uso y plan sugerido', async () => {
    render(
      await OpportunityCard({
        opportunity: {
          ...base,
          reason: 'beneficiaries_80',
          detail: {
            features: [
              { feature: 'beneficiaries', usage: 920, limit: 1000 },
              { feature: 'push_notifications_monthly', usage: 85, limit: 100 },
            ],
            next_plan: 'pro',
          },
        },
        owners: [],
        locale: 'es-AR',
      }),
    );
    expect(screen.getByText('growth.nearLimit')).toBeInTheDocument();
    expect(screen.getByText('920 / 1.000')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'features.push_notifications_monthly' })).toHaveAttribute('aria-valuenow', '85');
    expect(screen.getByText(/growth.upgrade .*plans.pro/)).toBeInTheDocument();
  });

  it('crecimiento en el plan más alto y con el tope alcanzado', async () => {
    render(
      await OpportunityCard({
        opportunity: { ...base, reason: 'notifications_exhausted', detail: { features: [], next_plan: null } },
        owners: [],
        locale: 'es-AR',
      }),
    );
    expect(screen.getByText('growth.atLimit')).toBeInTheDocument();
    expect(screen.getByText('growth.topPlan')).toBeInTheDocument();
  });

  it('crecimiento sin features en el detalle', async () => {
    render(
      await OpportunityCard({
        opportunity: { ...base, reason: 'beneficiaries_max', detail: { next_plan: 'enterprise' } },
        owners: [],
        locale: 'es-AR',
      }),
    );
    expect(screen.getByText('growth.atLimit')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});
