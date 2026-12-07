jest.mock('next-intl/server', () => ({
  getTranslations: jest.fn(() =>
    Promise.resolve((key: string, values?: Record<string, string>) =>
      values ? `${key}:${JSON.stringify(values)}` : key,
    ),
  ),
}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, href }: any) => <a href={href}>{children}</a>,
}));

let rows: { plan: string }[] | null = [];
jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(async () => {
    const query: any = {
      select: () => query,
      eq: () => query,
      then: (resolve: (v: unknown) => void) => resolve({ data: rows }),
    };
    return { from: () => query };
  }),
}));

import { renderToStaticMarkup } from 'react-dom/server';

import { PlanFeatureLocked } from '@/components/dashboard/plan/plan-feature-locked';

async function render() {
  return renderToStaticMarkup(
    await PlanFeatureLocked({ feature: 'campaigns', children: <p>maqueta</p> }),
  );
}

describe('PlanFeatureLocked', () => {
  it('desenfoca la maqueta y nombra el plan más bajo que la incluye', async () => {
    rows = [{ plan: 'enterprise' }, { plan: 'pro' }];
    const html = await render();
    expect(html).toContain('maqueta');
    expect(html).toContain('blur-[5px]');
    expect(html).toContain('title:{&quot;plan&quot;:&quot;planPro&quot;}');
    expect(html).toContain('features.campaigns');
    expect(html).toContain('benefits.campaigns');
    expect(html).toContain('href="/dashboard/settings/plan"');
    expect(html).toContain('href="/planes"');
  });

  it('sin plan_limits muestra el título genérico', async () => {
    rows = null;
    expect(await render()).toContain('titleFallback');
  });
});
