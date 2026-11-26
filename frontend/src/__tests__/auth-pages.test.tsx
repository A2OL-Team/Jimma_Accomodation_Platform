import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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
});
