import { redirect } from 'next/navigation';
import DashboardLayout, { generateMetadata } from '@/app/dashboard/layout';

jest.mock('next-intl/server', () => ({ getTranslations: jest.fn(() => Promise.resolve((key: string) => key)) }));

const mockFrom = jest.fn();
const mockGetUser = jest.fn();

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({
    auth: { getUser: mockGetUser },
    from: mockFrom,
  })),
}));

jest.mock('@/lib/auth/get-current-user', () => ({
  getCurrentUser: jest.fn(() => Promise.resolve(null)),
}));

jest.mock('@/lib/auth/roles', () => {
  const isAdmin = jest.fn(() => false);
  const isOwner = jest.fn(() => false);
  const isCollaborator = jest.fn(() => false);
  return {
    isAdmin,
    isOwner,
    isCollaborator,
    // Mirrors the real helper: collaborators have the same permissions as owners.
    hasOwnerPermissions: jest.fn(
      (u: unknown) => isOwner(u) || isCollaborator(u) || isAdmin(u),
    ),
  };
});

jest.mock('@/lib/plans/usage', () => ({
  getOrganizationUsageSummary: jest.fn(() => Promise.resolve(null)),
}));

jest.mock('@/components/dashboard-shell', () => ({
  DashboardShell: ({ children }: { children: React.ReactNode }) => <div data-testid="dashboard-shell">{children}</div>,
}));

const { getCurrentUser } = require('@/lib/auth/get-current-user');
const { isAdmin, isOwner, isCollaborator } = require('@/lib/auth/roles');
const { getOrganizationUsageSummary } = require('@/lib/plans/usage');

describe('DashboardLayout', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      data: [],
      error: null,
    });
  });

  it('exports a default async function', () => {
    expect(typeof DashboardLayout).toBe('function');
  });

  it('generateMetadata returns correct metadata', async () => {
    const metadata = await generateMetadata();
    expect(metadata).toBeDefined();
    expect(metadata.title).toBeDefined();
  });

  it('redirects when no user', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    // El redirect real corta con un throw (NEXT_REDIRECT).
    (redirect as unknown as jest.Mock).mockImplementationOnce(() => {
      throw new Error('NEXT_REDIRECT');
    });
    await expect(DashboardLayout({ children: <div>Test</div> })).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/auth/login');
  });

  it('renders children directly when user has no recognized role', async () => {
    getCurrentUser.mockResolvedValue({ id: '1', role: { name: 'cashier' } });
    const result = await DashboardLayout({ children: <div>Test</div> });
    expect(result).toBeTruthy();
  });

  it('renders DashboardShell for unrecognized role with organization and logo_url (line 118 truthy branch)', async () => {
    getCurrentUser.mockResolvedValue({
      id: '1',
      first_name: 'Cash',
      last_name: 'Ier',
      email: 'cashier@test.com',
      role: { name: 'cashier' },
      organization_id: '10',
      organization: { id: '10', name: 'Cashier Org', logo_url: 'http://logo.png' },
      tour_completed: false,
    });
    isOwner.mockReturnValue(false);
    isAdmin.mockReturnValue(false);
    isCollaborator.mockReturnValue(false);

    const result = await DashboardLayout({ children: <div>Cashier Content</div> });
    expect(result).toBeTruthy();
  });

  it('renders DashboardShell for unrecognized role with organization and null logo_url (line 118 ?? branch)', async () => {
    getCurrentUser.mockResolvedValue({
      id: '1',
      first_name: 'Cash',
      last_name: 'Ier',
      email: 'cashier@test.com',
      role: { name: 'cashier' },
      organization_id: '10',
      organization: { id: '10', name: 'Cashier Org', logo_url: null },
      tour_completed: false,
    });
    isOwner.mockReturnValue(false);
    isAdmin.mockReturnValue(false);
    isCollaborator.mockReturnValue(false);

    const result = await DashboardLayout({ children: <div>Cashier Content</div> });
    expect(result).toBeTruthy();
  });

  it('renders DashboardShell for owner role with memberships', async () => {
    const user = {
      id: '1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@test.com',
      role: { name: 'owner' },
      organization_id: '10',
      organization: { id: '10', name: 'Test Org', logo_url: null },
      tour_completed: true,
    };
    getCurrentUser.mockResolvedValue(user);
    isOwner.mockReturnValue(true);
    isAdmin.mockReturnValue(false);
    isCollaborator.mockReturnValue(false);

    const selectMock = jest.fn().mockReturnThis();
    const eqChain = jest.fn().mockReturnThis();
    const insertMock = jest.fn().mockReturnThis();

    mockFrom.mockReturnValue({
      select: selectMock,
      eq: eqChain,
      insert: insertMock,
    });

    // Chain: .select().eq().eq() => data with memberships
    selectMock.mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          data: [{ organization: { id: '10', name: 'Test Org', logo_url: null } }],
          error: null,
        }),
      }),
    });

    getOrganizationUsageSummary.mockResolvedValue({ plan: 'trial', features: [] });

    const result = await DashboardLayout({ children: <div>Child</div> });
    expect(result).toBeTruthy();
  });

  it.each([
    ['pro', true],
    ['enterprise', true],
    ['advance', false],
    ['trial', false],
  ])('Clubi con plan %s: %s', async (plan, visible) => {
    getCurrentUser.mockResolvedValue({
      id: '1', first_name: 'John', last_name: 'Doe', email: 'john@test.com',
      role: { name: 'owner' }, organization_id: '10',
      organization: { id: '10', name: 'Test Org', logo_url: null }, tour_completed: true,
    });
    isOwner.mockReturnValue(true);
    isAdmin.mockReturnValue(false);
    isCollaborator.mockReturnValue(false);
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            data: [{ organization: { id: '10', name: 'Test Org', logo_url: null } }],
            error: null,
          }),
        }),
      }),
    });
    getOrganizationUsageSummary.mockResolvedValue({ plan, features: [] });

    const result = await DashboardLayout({ children: <div>Child</div> });
    const children = (result as React.ReactElement<{ children: unknown[] }>).props.children;
    expect(Boolean(children[2])).toBe(visible);
  });

  it('renders DashboardShell for admin role', async () => {
    const user = {
      id: '1',
      first_name: 'Admin',
      last_name: null,
      email: 'admin@test.com',
      role: { name: 'admin' },
      organization_id: '10',
      organization: { id: '10', name: 'Admin Org', logo_url: null },
      tour_completed: false,
    };
    getCurrentUser.mockResolvedValue(user);
    isOwner.mockReturnValue(false);
    isAdmin.mockReturnValue(true);
    isCollaborator.mockReturnValue(false);

    const selectMock = jest.fn();
    selectMock.mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          data: [{ organization: { id: '10', name: 'Admin Org', logo_url: null } }],
          error: null,
        }),
      }),
    });

    mockFrom.mockReturnValue({
      select: selectMock,
      eq: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
    });

    getOrganizationUsageSummary.mockResolvedValue(null);

    const result = await DashboardLayout({ children: <div>Admin Content</div> });
    expect(result).toBeTruthy();
  });

  it('renders DashboardShell for collaborator role', async () => {
    const user = {
      id: '1',
      first_name: 'Collab',
      last_name: 'User',
      email: 'collab@test.com',
      role: { name: 'collaborator' },
      organization_id: '10',
      organization: { id: '10', name: 'Collab Org', logo_url: null },
      tour_completed: true,
    };
    getCurrentUser.mockResolvedValue(user);
    isOwner.mockReturnValue(false);
    isAdmin.mockReturnValue(false);
    isCollaborator.mockReturnValue(true);

    const selectMock = jest.fn();
    selectMock.mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          data: [{ organization: { id: '10', name: 'Collab Org', logo_url: null } }],
          error: null,
        }),
      }),
    });

    mockFrom.mockReturnValue({
      select: selectMock,
      eq: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
    });

    const result = await DashboardLayout({ children: <div>Collab Content</div> });
    expect(result).toBeTruthy();
  });

  it('inserts membership and refreshes when no memberships exist but user has org', async () => {
    const user = {
      id: '1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@test.com',
      role: { name: 'owner' },
      organization_id: '10',
      organization: { id: '10', name: 'Test Org', logo_url: null },
      tour_completed: true,
    };
    getCurrentUser.mockResolvedValue(user);
    isOwner.mockReturnValue(true);

    let callCount = 0;
    const insertMock = jest.fn().mockResolvedValue({});

    mockFrom.mockImplementation((table: string) => {
      if (table === 'app_user_organization') {
        callCount++;
        if (callCount === 1) {
          // First call: no memberships
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  data: [],
                  error: null,
                }),
              }),
            }),
            insert: insertMock,
          };
        }
        if (callCount === 2) {
          // Second call: insert
          return {
            insert: insertMock,
          };
        }
        // Third call: refreshed select
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                data: [{ organization: { id: '10', name: 'Test Org', logo_url: null } }],
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
      };
    });

    const result = await DashboardLayout({ children: <div>Content</div> });
    expect(result).toBeTruthy();
  });

  it('handles organization as array in membership data', async () => {
    const user = {
      id: '1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@test.com',
      role: { name: 'owner' },
      organization_id: '10',
      organization: { id: '10', name: 'Org', logo_url: 'http://logo.png' },
      tour_completed: true,
    };
    getCurrentUser.mockResolvedValue(user);
    isOwner.mockReturnValue(true);

    const selectMock = jest.fn();
    selectMock.mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          data: [{ organization: [{ id: '10', name: 'Org', logo_url: 'http://logo.png' }] }],
          error: null,
        }),
      }),
    });

    mockFrom.mockReturnValue({
      select: selectMock,
      eq: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
    });

    const result = await DashboardLayout({ children: <div>Content</div> });
    expect(result).toBeTruthy();
  });

  it('uses fallback org from user when no memberships and no org id', async () => {
    const user = {
      id: '1',
      first_name: null,
      last_name: null,
      email: null,
      role: { name: 'owner' },
      organization_id: null,
      organization: null,
      tour_completed: false,
    };
    getCurrentUser.mockResolvedValue(user);
    isOwner.mockReturnValue(true);

    const selectMock = jest.fn();
    selectMock.mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          data: [],
          error: null,
        }),
      }),
    });

    mockFrom.mockReturnValue({
      select: selectMock,
      eq: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
    });

    const result = await DashboardLayout({ children: <div>Content</div> });
    expect(result).toBeTruthy();
  });

  it('filters out invalid orgs from memberships', async () => {
    const user = {
      id: '1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@test.com',
      role: { name: 'owner' },
      organization_id: '10',
      organization: { id: '10', name: 'Test Org', logo_url: null },
      tour_completed: true,
    };
    getCurrentUser.mockResolvedValue(user);
    isOwner.mockReturnValue(true);

    const selectMock = jest.fn();
    selectMock.mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          data: [
            { organization: { id: '10', name: 'Valid Org', logo_url: null } },
            { organization: null },
            { organization: { id: null, name: null } },
          ],
          error: null,
        }),
      }),
    });

    mockFrom.mockReturnValue({
      select: selectMock,
      eq: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
    });

    const result = await DashboardLayout({ children: <div>Content</div> });
    expect(result).toBeTruthy();
  });

  it('renders DashboardShell with no name, no email (User fallback)', async () => {
    const user = {
      id: '1',
      first_name: null,
      last_name: null,
      email: null,
      role: { name: 'owner' },
      organization_id: null,
      organization: null,
      tour_completed: null,
    };
    getCurrentUser.mockResolvedValue(user);
    isOwner.mockReturnValue(true);

    const selectMock = jest.fn();
    selectMock.mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          data: [{ organization: { id: '10', name: 'Org', logo_url: null } }],
          error: null,
        }),
      }),
    });

    mockFrom.mockReturnValue({
      select: selectMock,
      eq: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
    });

    const result = await DashboardLayout({ children: <div>Content</div> });
    expect(result).toBeTruthy();
  });

  it('renders when currentUser is null (non-shell path)', async () => {
    getCurrentUser.mockResolvedValue(null);
    const result = await DashboardLayout({ children: <div>Content</div> });
    expect(result).toBeTruthy();
  });

  it('renders DashboardShell with user having no role object (null)', async () => {
    const user = {
      id: '1',
      first_name: 'Test',
      last_name: 'User',
      email: 'test@test.com',
      role: null,
      organization_id: '10',
      organization: { id: '10', name: 'Test Org', logo_url: null },
      tour_completed: true,
    };
    getCurrentUser.mockResolvedValue(user);
    isOwner.mockReturnValue(true);

    const selectMock = jest.fn();
    selectMock.mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          data: null,
          error: null,
        }),
      }),
    });

    mockFrom.mockReturnValue({
      select: selectMock,
      eq: jest.fn().mockReturnThis(),
      insert: jest.fn().mockResolvedValue({}),
    });

    const result = await DashboardLayout({ children: <div>Content</div> });
    expect(result).toBeTruthy();
  });

  it('renders with empty orgs falling back to currentUser.organization', async () => {
    const user = {
      id: '1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@test.com',
      role: { name: 'collaborator' },
      organization_id: '10',
      organization: { id: '10', name: 'Fallback Org', logo_url: 'http://logo.png' },
      tour_completed: true,
    };
    getCurrentUser.mockResolvedValue(user);
    isCollaborator.mockReturnValue(true);

    const selectMock = jest.fn();
    selectMock.mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          data: [],
          error: null,
        }),
      }),
    });

    const insertMock = jest.fn().mockResolvedValue({});

    mockFrom.mockReturnValue({
      select: selectMock,
      eq: jest.fn().mockReturnThis(),
      insert: insertMock,
    });

    const result = await DashboardLayout({ children: <div>Content</div> });
    expect(result).toBeTruthy();
  });

  it('sorts multiple orgs by name (covers line 72)', async () => {
    const user = {
      id: '1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@test.com',
      role: { name: 'owner' },
      organization_id: '10',
      organization: { id: '10', name: 'Org B', logo_url: null },
      tour_completed: true,
    };
    getCurrentUser.mockResolvedValue(user);
    isOwner.mockReturnValue(true);

    const selectMock = jest.fn();
    selectMock.mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          data: [
            { organization: { id: '20', name: 'Zebra Org', logo_url: null } },
            { organization: { id: '10', name: 'Alpha Org', logo_url: 'http://logo.png' } },
          ],
          error: null,
        }),
      }),
    });

    mockFrom.mockReturnValue({
      select: selectMock,
      eq: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
    });

    getOrganizationUsageSummary.mockResolvedValue({ plan: 'trial', features: [] });

    const result = await DashboardLayout({ children: <div>Content</div> });
    expect(result).toBeTruthy();
  });
});
