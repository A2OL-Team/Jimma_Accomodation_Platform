import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { AuthProvider } from '@/context/AuthContext';
import { LocaleProvider } from '@/i18n/LocaleContext';
import LoginPage from '@/app/login/page';
import RegisterPage from '@/app/register/page';
import AccountPage from '@/app/account/page';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { AuthUser } from '@/types/auth';

const replaceMock = vi.fn();
const pushMock = vi.fn();
let currentPathname = '/login';
let currentSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
  usePathname: () => currentPathname,
  useSearchParams: () => currentSearchParams,
}));

vi.mock('@/lib/api-client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api-client')>('@/lib/api-client');
  return {
    ...actual,
    apiClient: {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
  };
});

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <AuthProvider>
      <LocaleProvider>{ui}</LocaleProvider>
    </AuthProvider>
  );
}

const guestUser: AuthUser = {
  id: 10,
  uuid: 'u-10',
  email: 'guest@jimma.et',
  role: 'GUEST',
  firstName: 'Bona',
  lastName: 'Gemechu',
  phone: '+251911223344',
  locale: 'en',
  isActive: true,
};

const managerUser: AuthUser = {
  id: 20,
  uuid: 'u-20',
  email: 'manager@jimma.et',
  role: 'HOTEL_MANAGER',
  hotelId: 3,
  firstName: 'Dawit',
  lastName: 'Alemu',
  locale: 'en',
  isActive: true,
};

const superAdminUser: AuthUser = {
  id: 1,
  uuid: 'u-1',
  email: 'admin@jimma.et',
  role: 'SUPER_ADMIN',
  firstName: 'Admin',
  lastName: 'User',
  locale: 'en',
  isActive: true,
};

describe('Authentication and Account Management pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentPathname = '/login';
    currentSearchParams = new URLSearchParams();
    document.cookie = 'NEXT_LOCALE=en; path=/';
  });

  it('handles login failure and role-based login success redirects', async () => {
    vi.mocked(apiClient.get).mockRejectedValue(new ApiClientError('Unauthorized', 401));
    vi.mocked(apiClient.post)
      .mockRejectedValueOnce(new ApiClientError('Invalid email or password', 401))
      .mockResolvedValueOnce({ user: managerUser, accessToken: 'tok' });

    renderWithProviders(<LoginPage />);

    const emailInput = await screen.findByLabelText('Email Address');
    const passwordInput = screen.getByLabelText('Password');

    fireEvent.change(emailInput, { target: { value: 'manager@jimma.et' } });
    fireEvent.change(passwordInput, { target: { value: 'wrongpass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(await screen.findByText('Invalid email or password')).toBeTruthy();

    fireEvent.change(passwordInput, { target: { value: 'correctpass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/hotel'));
  });

  it('redirects SUPER_ADMIN to /admin when already authenticated on login page', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(superAdminUser);

    renderWithProviders(<LoginPage />);

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/admin'));
  });

  it('validates registration form and registers a guest account', async () => {
    vi.mocked(apiClient.get).mockRejectedValue(new ApiClientError('Unauthorized', 401));
    vi.mocked(apiClient.post).mockResolvedValueOnce({ user: guestUser, accessToken: 'tok' });

    renderWithProviders(<RegisterPage />);

    fireEvent.change(await screen.findByLabelText('First Name'), { target: { value: 'Bona' } });
    fireEvent.change(screen.getByLabelText('Last Name'), { target: { value: 'Gemechu' } });
    fireEvent.change(screen.getByLabelText('Email Address'), {
      target: { value: 'guest@jimma.et' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Password123' } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), {
      target: { value: 'Mismatch123' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(await screen.findByText('Passwords do not match.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Confirm Password'), {
      target: { value: 'Password123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() =>
      expect(apiClient.post).toHaveBeenCalledWith('/auth/register', {
        email: 'guest@jimma.et',
        password: 'Password123',
        firstName: 'Bona',
        lastName: 'Gemechu',
      })
    );
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/my-reservations'));
  });

  it('protects /account when unauthenticated without exposing profile data', async () => {
    currentPathname = '/account';
    vi.mocked(apiClient.get).mockRejectedValue(new ApiClientError('Unauthorized', 401));

    renderWithProviders(<AccountPage />);

    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith('/login?redirect=%2Faccount')
    );
    expect(screen.queryByText('Profile Information')).toBeNull();
  });

  it('loads and updates profile, changes password, and supports logout on /account', async () => {
    currentPathname = '/account';
    vi.mocked(apiClient.get).mockResolvedValueOnce(guestUser);
    vi.mocked(apiClient.patch)
      .mockResolvedValueOnce({ ...guestUser, firstName: 'Bona Updated' })
      .mockResolvedValueOnce(null);
    vi.mocked(apiClient.post).mockResolvedValueOnce(null);

    renderWithProviders(<AccountPage />);

    expect(await screen.findByText('Profile Information')).toBeTruthy();
    expect(screen.getByText('guest@jimma.et')).toBeTruthy();

    // Update profile
    fireEvent.change(screen.getByLabelText('First Name'), {
      target: { value: 'Bona Updated' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

    await waitFor(() =>
      expect(apiClient.patch).toHaveBeenCalledWith('/auth/me', {
        firstName: 'Bona Updated',
        lastName: 'Gemechu',
        phone: '+251911223344',
        locale: 'en',
      })
    );
    expect(await screen.findByText('Your profile has been updated.')).toBeTruthy();

    // Change password -> revokes session & redirects to login
    fireEvent.change(screen.getByLabelText('Current Password'), {
      target: { value: 'OldPass123' },
    });
    fireEvent.change(screen.getByLabelText('New Password'), {
      target: { value: 'NewPass123!' },
    });
    fireEvent.change(screen.getByLabelText('Confirm New Password'), {
      target: { value: 'NewPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

    await waitFor(() =>
      expect(apiClient.patch).toHaveBeenCalledWith('/auth/password', {
        currentPassword: 'OldPass123',
        newPassword: 'NewPass123!',
      })
    );
    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith('/login?reason=password_changed')
    );
  });

  it('logs out via header button', async () => {
    currentPathname = '/account';
    vi.mocked(apiClient.get).mockResolvedValueOnce(guestUser);
    vi.mocked(apiClient.post).mockResolvedValueOnce(null);

    renderWithProviders(<AccountPage />);

    expect(await screen.findByText('Profile Information')).toBeTruthy();
    const logoutBtn = screen.getAllByRole('button', { name: 'Sign Out' })[0];
    fireEvent.click(logoutBtn);

    await waitFor(() =>
      expect(apiClient.post).toHaveBeenCalledWith('/auth/logout', undefined, {
        skipAuthRefresh: true,
      })
    );
    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith('/login?redirect=%2Faccount')
    );
  });

  it('renders Continue with Google on login and register pages', async () => {
    currentPathname = '/login';
    vi.mocked(apiClient.get).mockRejectedValueOnce(new Error('Unauthenticated'));

    const { unmount } = renderWithProviders(<LoginPage />);
    expect(
      await screen.findByRole('button', { name: 'Continue with Google' })
    ).toBeTruthy();
    unmount();

    currentPathname = '/register';
    vi.mocked(apiClient.get).mockRejectedValueOnce(new Error('Unauthenticated'));
    renderWithProviders(<RegisterPage />);
    expect(
      await screen.findByRole('button', { name: 'Continue with Google' })
    ).toBeTruthy();
  });

  it('authenticates via Google Identity Services callback on login and redirects guest', async () => {
    const originalClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';

    let capturedCallback: ((resp: { credential?: string }) => void) | null = null;
    window.google = {
      accounts: {
        id: {
          initialize: vi.fn((config) => {
            capturedCallback = config.callback;
          }),
          renderButton: vi.fn(),
        },
      },
    };

    currentPathname = '/login';
    vi.mocked(apiClient.get).mockRejectedValueOnce(new Error('Unauthenticated'));
    vi.mocked(apiClient.post).mockReset();
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      user: guestUser,
      accessToken: 'google-access-token',
    });

    try {
      renderWithProviders(<LoginPage />);
      await waitFor(() => expect(capturedCallback).not.toBeNull());

      await act(async () => {
        await capturedCallback?.({ credential: 'mock-google-id-token' });
      });

      await waitFor(() =>
        expect(apiClient.post).toHaveBeenCalledWith('/auth/google', {
          idToken: 'mock-google-id-token',
        })
      );
      await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/my-reservations'));
    } finally {
      delete window.google;
      if (originalClientId === undefined) {
        delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
      } else {
        process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = originalClientId;
      }
    }
  });

  it('updates notification language independently without changing UI language and supports SMS consent withdrawal on /account', async () => {
    currentPathname = '/account';
    const optedInGuest: AuthUser = {
      ...guestUser,
      locale: 'en',
      notificationLocale: 'en',
      smsNotificationsEnabled: true,
      smsConsentAt: '2026-12-01T07:00:00.000Z',
    };
    const updatedAfterLang: AuthUser = {
      ...optedInGuest,
      notificationLocale: 'am',
    };
    const updatedAfterWithdraw: AuthUser = {
      ...updatedAfterLang,
      smsNotificationsEnabled: false,
      smsConsentAt: null,
    };

    let currentMockUser: AuthUser = { ...optedInGuest };
    vi.mocked(apiClient.get).mockImplementation(async (path: string) => {
      if (path === '/auth/me') {
        return currentMockUser;
      }
      if (path === '/notifications/unread-count') {
        return { unreadCount: 0 };
      }
      return { total: 0, unreadCount: 0, page: 1, limit: 20, totalPages: 1, notifications: [] };
    });

    vi.mocked(apiClient.patch).mockImplementation(async (path: string, body?: unknown) => {
      const payload = (body || {}) as Record<string, unknown>;
      if (path === '/notifications/preferences') {
        if (payload.withdrawConsent) {
          currentMockUser = { ...updatedAfterWithdraw };
          return {
            inAppEnabled: true,
            smsNotificationsEnabled: false,
            smsConsentAt: null,
            notificationLocale: currentMockUser.notificationLocale ?? 'en',
            hasValidEthiopianPhone: true,
            phoneMasked: '+251****3344',
          };
        }
        currentMockUser = {
          ...currentMockUser,
          notificationLocale:
            (payload.notificationLocale as AuthUser['notificationLocale']) ??
            currentMockUser.notificationLocale,
        };
        return {
          inAppEnabled: true,
          smsNotificationsEnabled: Boolean(currentMockUser.smsNotificationsEnabled),
          smsConsentAt: currentMockUser.smsConsentAt ?? null,
          notificationLocale: currentMockUser.notificationLocale ?? 'en',
          hasValidEthiopianPhone: true,
          phoneMasked: '+251****3344',
        };
      }
      return currentMockUser;
    });

    renderWithProviders(<AccountPage />);

    expect(await screen.findByText('Notification Preferences')).toBeTruthy();
    expect(screen.getByText('Always Enabled')).toBeTruthy();

    // Change notification language independently to Amharic
    fireEvent.change(screen.getByLabelText('Notification Language'), {
      target: { value: 'am' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Notification Preferences' }));

    await waitFor(() =>
      expect(apiClient.patch).toHaveBeenCalledWith('/notifications/preferences', {
        smsNotificationsEnabled: true,
        consentAccepted: true,
        notificationLocale: 'am',
      })
    );
    expect(
      await screen.findByText('Notification preferences updated successfully.')
    ).toBeTruthy();
    // Website UI language remains English
    expect(document.documentElement.lang).toBe('en');

    // Explicitly withdraw SMS consent
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw SMS Consent' }));

    await waitFor(() =>
      expect(apiClient.patch).toHaveBeenCalledWith('/notifications/preferences', {
        smsNotificationsEnabled: false,
        withdrawConsent: true,
      })
    );
    expect(
      await screen.findByText(
        'SMS consent has been withdrawn and SMS notifications are disabled.'
      )
    ).toBeTruthy();
    expect(screen.getByText('No active consent')).toBeTruthy();
  });

  it('toggles password visibility with accessible eye button and renders prepared YOOYA logo', async () => {
    currentPathname = '/login';
    vi.mocked(apiClient.get).mockRejectedValue(new ApiClientError('Unauthorized', 401));

    renderWithProviders(<LoginPage />);

    const passwordInput = (await screen.findByLabelText('Password')) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    const toggleBtn = screen.getByRole('button', { name: 'Show password' });
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Hide password' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordInput.type).toBe('password');

    const logos = document.querySelectorAll('img[src*="photo_1_2026-12-01_00-46-53.jpg"]');
    expect(logos.length).toBeGreaterThanOrEqual(3); // Header, Login Card, Footer
  });

  it('localizes Google Sign-In label and GIS renderButton locale across en, am, and or', async () => {
    const originalClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';

    const renderButtonMock = vi.fn();
    window.google = {
      accounts: {
        id: {
          initialize: vi.fn(),
          renderButton: renderButtonMock,
        },
      },
    };

    currentPathname = '/login';
    vi.mocked(apiClient.get).mockRejectedValue(new ApiClientError('Unauthorized', 401));

    try {
      renderWithProviders(<LoginPage />);
      await waitFor(() =>
        expect(renderButtonMock).toHaveBeenCalledWith(
          expect.any(HTMLElement),
          expect.objectContaining({ locale: 'en' })
        )
      );

      const localeSelect = screen.getByLabelText('Language');
      await act(async () => {
        fireEvent.change(localeSelect, { target: { value: 'am' } });
      });
      await waitFor(() =>
        expect(renderButtonMock).toHaveBeenCalledWith(
          expect.any(HTMLElement),
          expect.objectContaining({ locale: 'am' })
        )
      );

      await act(async () => {
        fireEvent.change(localeSelect, { target: { value: 'or' } });
      });
      await waitFor(() =>
        expect(renderButtonMock).toHaveBeenCalledWith(
          expect.any(HTMLElement),
          expect.objectContaining({ locale: 'om' })
        )
      );
    } finally {
      delete window.google;
      if (originalClientId === undefined) {
        delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
      } else {
        process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = originalClientId;
      }
    }
  });
});
