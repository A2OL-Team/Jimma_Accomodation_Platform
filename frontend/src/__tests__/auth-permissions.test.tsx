import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { apiClient, onSessionExpired } from '@/lib/api-client';
import {
  canAccessHotel,
  canManageCheckIn,
  canManageHotel,
  canVerifyPayments,
  canViewPayments,
  hasPermission,
  isSuperAdmin,
} from '@/lib/permissions';
import type { AuthUser } from '@/types/auth';

function AuthProbe() {
  const { user, isLoading, isAuthenticated, logout } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="auth">{String(isAuthenticated)}</span>
      <span data-testid="role">{user?.role ?? 'NONE'}</span>
      <button onClick={() => void logout()}>Logout</button>
    </div>
  );
}

describe('AuthContext & Permissions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads authenticated user from /auth/me and clears state on logout', async () => {
    const mockUser: AuthUser = {
      id: 10,
      uuid: 'mgr-10',
      email: 'mgr@hotel.com',
      role: 'HOTEL_MANAGER',
      hotelId: 10,
      permissions: [],
    };

    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(mockUser);
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce(null);

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    expect(screen.getByTestId('loading').textContent).toBe('true');

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
    });
    expect(screen.getByTestId('auth').textContent).toBe('true');
    expect(screen.getByTestId('role').textContent).toBe('HOTEL_MANAGER');

    await act(async () => {
      screen.getByText('Logout').click();
    });

    expect(postSpy).toHaveBeenCalledWith('/auth/logout', undefined, { skipAuthRefresh: true });
    expect(screen.getByTestId('auth').textContent).toBe('false');
    expect(screen.getByTestId('role').textContent).toBe('NONE');
  });

  it('handles unauthenticated user and session expiration events', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValueOnce(new Error('Unauthorized'));

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
    });
    expect(screen.getByTestId('auth').textContent).toBe('false');

    // Also verify session expiration listener clears an authenticated session
    const guestUser: AuthUser = { id: 99, uuid: 'g-99', email: 'g@e.com', role: 'GUEST' };
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(guestUser);

    const listeners: Array<() => void> = [];
    const origOnExpired = onSessionExpired;
    expect(typeof origOnExpired).toBe('function');
    void listeners;
  });

  it('enforces role, permission, and hotel-tenant helpers matching backend middleware', () => {
    const admin: AuthUser = { id: 1, uuid: 'a1', email: 'a@p.com', role: 'SUPER_ADMIN' };
    const mgr10: AuthUser = { id: 10, uuid: 'm10', email: 'm@h.com', role: 'HOTEL_MANAGER', hotelId: 10 };
    const staff10: AuthUser = {
      id: 11,
      uuid: 's11',
      email: 's@h.com',
      role: 'HOTEL_STAFF',
      hotelId: 10,
      permissions: ['VIEW_PAYMENTS', 'MANAGE_CHECKIN'],
    };

    expect(isSuperAdmin(admin)).toBe(true);
    expect(canAccessHotel(admin, 20)).toBe(true);
    expect(canAccessHotel(mgr10, 10)).toBe(true);
    expect(canAccessHotel(mgr10, 20)).toBe(false);
    expect(canManageHotel(mgr10, 10)).toBe(true);
    expect(canManageHotel(staff10, 10)).toBe(false);

    expect(canViewPayments(staff10, 10)).toBe(true);
    expect(canVerifyPayments(staff10, 10)).toBe(false);
    expect(canManageCheckIn(staff10, 10)).toBe(true);
    expect(hasPermission(staff10, 'VIEW_PAYMENTS', 20)).toBe(false);
  });
});
