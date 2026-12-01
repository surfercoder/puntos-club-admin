import RootLayout, { generateMetadata } from '@/app/layout';

jest.mock('next-intl/server', () => ({
  getLocale: jest.fn(() => Promise.resolve('es')),
  getMessages: jest.fn(() => Promise.resolve({})),
  getTranslations: jest.fn(() => Promise.resolve((key: string) => key)),
}));


jest.mock('next-intl', () => ({
  NextIntlClientProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/components/ui/sonner', () => ({
  Toaster: () => <div data-testid="toaster" />,
}));

jest.mock('@/components/providers/google-maps-provider', () => ({
  GoogleMapsProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@vercel/analytics/next', () => ({
  Analytics: () => <div data-testid="vercel-analytics" />,
}));

jest.mock('@vercel/speed-insights/next', () => ({
  SpeedInsights: () => <div data-testid="vercel-speed-insights" />,
}));

jest.mock('@/lib/env', () => ({
  env: { NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: 'test-key' },
}));

describe('RootLayout', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  it('exports a default async function', () => {
    expect(typeof RootLayout).toBe('function');
  });

  it('renders children', async () => {
    const result = await RootLayout({ children: <div>Test</div> });
    expect(result).toBeTruthy();
  });

  it('generateMetadata returns correct metadata', async () => {
    const metadata = await generateMetadata();
    expect(metadata).toBeDefined();
    expect(metadata.title).toBeDefined();
  });
});
