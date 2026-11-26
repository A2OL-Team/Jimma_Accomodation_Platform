import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthProvider } from '@/context/AuthContext';
import { LocaleProvider } from '@/i18n/LocaleContext';
import AdminPortalLayout from '@/app/admin/layout';
import AdminDashboardPage from '@/app/admin/page';
import AdminHotelsPage from '@/app/admin/hotels/page';
import AdminUsersPage from '@/app/admin/users/page';
import AdminReservationsPage from '@/app/admin/reservations/page';
import AdminPaymentsPage from '@/app/admin/payments/page';
import AdminCommissionsPage from '@/app/admin/commissions/page';
import AdminAuditLogsPage from '@/app/admin/audit-logs/page';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { adminApi } from '@/services/admin-api';
import type { AuthUser } from '@/types/auth';

const replaceMock = vi.fn();
let currentPathname = '/admin';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  usePathname: () => currentPathname,
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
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

const superAdminUser: AuthUser = {
  id: 1,
  uuid: 'adm-1',
  email: 'admin@jimma.et',
  role: 'SUPER_ADMIN',
  firstName: 'Super',
  lastName: 'Admin',
  locale: 'en',
  isActive: true,
};

const managerUser: AuthUser = {
  id: 2,
  uuid: 'mgr-2',
  email: 'mgr@hotel7.et',
  role: 'HOTEL_MANAGER',
  hotelId: 7,
  locale: 'en',
  isActive: true,
};

describe('Super Admin Portal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    replaceMock.mockReset();
    currentPathname = '/admin';
    document.cookie = 'NEXT_LOCALE=en; path=/';
    vi.mocked(apiClient.get).mockImplementation(async (path: string) => {
      if (path === '/auth/me') return superAdminUser;
      throw new Error(`Unexpected GET ${path}`);
    });
  });

  it('redirects non-SUPER_ADMIN users away from /admin', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(managerUser);

    renderWithProviders(
      <AdminPortalLayout>
        <div>Admin Secret</div>
      </AdminPortalLayout>
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/hotel');
    });
    expect(screen.queryByText('Admin Secret')).toBeNull();
  });

  it('renders /admin layout and dashboard statistics for SUPER_ADMIN', async () => {
    vi.spyOn(adminApi, 'getDashboard').mockResolvedValueOnce({
      hotels: { total: 12, approved: 9, pendingApproval: 3, active: 10, inactive: 2 },
      reservations: {
        total: 140,
        online: 95,
        walkInAndPhone: 45,
        cancelled: 8,
        expired: 12,
        byStatus: {
          PENDING_PAYMENT: 5,
          PENDING_VERIFICATION: 4,
          CONFIRMED: 80,
          REJECTED: 2,
          EXPIRED: 12,
          CANCELLED: 8,
          CHECKED_IN: 15,
          CHECKED_OUT: 12,
          NO_SHOW: 2,
        },
      },
      guests: { total: 64 },
      payments: { verified: 88, pendingVerification: 6 },
      commissions: { total: 9500, outstanding: 2400, paid: 6800, waived: 300, currency: 'ETB' },
    });

    renderWithProviders(
      <AdminPortalLayout>
        <AdminDashboardPage />
      </AdminPortalLayout>
    );

    expect((await screen.findAllByText('Super Admin Portal')).length).toBeGreaterThan(0);
    expect(await screen.findByText('2400 ETB')).toBeTruthy();
    expect(screen.getByText('140')).toBeTruthy();
  });

  it('approves and deactivates hotels with confirmation dialog', async () => {
    const sampleHotel = {
      id: 7,
      uuid: 'h-7',
      name: 'Jimma Grand Hotel',
      slug: 'jimma-grand-hotel',
      city: 'Jimma',
      subCity: null,
      woreda: null,
      latitude: null,
      longitude: null,
      starRating: 4,
      contactPhone: '+251911111111',
      contactEmail: 'info@jimmagrand.et',
      isActive: true,
      isApproved: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };

    const listSpy = vi.spyOn(adminApi, 'listHotels').mockResolvedValue([sampleHotel]);
    const approveSpy = vi
      .spyOn(adminApi, 'setHotelApproval')
      .mockResolvedValue({ ...sampleHotel, isApproved: true });
    const activeSpy = vi
      .spyOn(adminApi, 'setHotelActive')
      .mockResolvedValue({ ...sampleHotel, isActive: false });

    renderWithProviders(<AdminHotelsPage />);

    expect(await screen.findByText('Jimma Grand Hotel')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Approve This Hotel?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith(7, true);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText('Change Hotel Active Status?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(activeSpy).toHaveBeenCalledWith(7, false);
    });
    expect(listSpy).toHaveBeenCalled();
  });

  it('lists users and toggles active status with confirmation', async () => {
    vi.spyOn(adminApi, 'listHotels').mockResolvedValue([]);
    vi.spyOn(adminApi, 'listUsers').mockResolvedValue({
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
      users: [
        {
          id: 15,
          uuid: 'u-15',
          email: 'mgr@hotel7.et',
          role: 'HOTEL_MANAGER',
          firstName: 'Abebe',
          lastName: 'Kebede',
          phone: null,
          locale: 'en',
          isActive: true,
          hotelId: 7,
          permissions: [],
          createdAt: '2026-11-01T00:00:00Z',
        },
      ],
    });
    const toggleSpy = vi.spyOn(adminApi, 'setUserActive').mockResolvedValue({
      id: 15,
      uuid: 'u-15',
      email: 'mgr@hotel7.et',
      role: 'HOTEL_MANAGER',
      firstName: 'Abebe',
      lastName: 'Kebede',
      phone: null,
      locale: 'en',
      isActive: false,
      hotelId: 7,
      permissions: [],
      createdAt: '2026-11-01T00:00:00Z',
    });

    renderWithProviders(<AdminUsersPage />);

    expect(await screen.findByText('mgr@hotel7.et')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText('Change User Active Status?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(toggleSpy).toHaveBeenCalledWith(15, false);
    });
  });

  it('lists cross-hotel reservations and triggers expired hold sweep', async () => {
    vi.spyOn(adminApi, 'listHotels').mockResolvedValue([]);
    vi.spyOn(adminApi, 'listReservations').mockResolvedValue({
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
      reservations: [
        {
          id: 99,
          uuid: 'res-99',
          hotelId: 7,
          userId: null,
          bookingRef: 'JIMM-99999999',
          bookingType: 'ONLINE',
          checkInDate: '2026-12-01',
          checkOutDate: '2026-12-03',
          nights: 2,
          adultCount: 2,
          childCount: 0,
          status: 'CONFIRMED',
          accommodationSubtotal: 2000,
          platformFeeAmount: 100,
          totalAmount: 2000,
          currency: 'ETB',
          specialRequests: null,
          expiresAt: null,
          createdAt: '2026-11-20T00:00:00Z',
          hotel: { id: 7, name: 'Jimma Grand Hotel', city: 'Jimma', contactPhone: null, contactEmail: null },
          guests: [{ id: 1, firstName: 'Chaltu', lastName: 'Tadesse', email: null, phone: null, isPrimary: true }],
        },
      ],
    });
    const sweepSpy = vi.spyOn(adminApi, 'sweepExpiredReservations').mockResolvedValue({ sweptCount: 2 });

    renderWithProviders(<AdminReservationsPage />);

    expect(await screen.findByText('JIMM-99999999')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sweep Expired Holds' }));

    await waitFor(() => {
      expect(sweepSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('lists platform payments and summary totals', async () => {
    vi.spyOn(adminApi, 'listHotels').mockResolvedValue([]);
    vi.spyOn(adminApi, 'getPaymentReport').mockResolvedValue({
      summary: { totalPayments: 1, totalAmount: 2500, currency: 'ETB' },
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
      payments: [
        {
          id: 50,
          uuid: 'pay-50',
          amount: 2500,
          currency: 'ETB',
          method: 'TELEBIRR',
          status: 'VERIFIED',
          referenceNumber: 'TXN-5050',
          paidAt: '2026-11-20T10:00:00Z',
          verifiedAt: '2026-11-20T11:00:00Z',
          createdAt: '2026-11-20T10:00:00Z',
          reservation: {
            id: 99,
            hotelId: 7,
            bookingRef: 'JIMM-99999999',
            bookingType: 'ONLINE',
            status: 'CONFIRMED',
          },
        },
      ],
    });

    renderWithProviders(<AdminPaymentsPage />);

    expect(await screen.findByText('TXN-5050')).toBeTruthy();
    expect(screen.getAllByText('2500 ETB').length).toBeGreaterThan(0);
  });

  it('settles hotel commissions with confirmation dialog', async () => {
    vi.spyOn(adminApi, 'getHotelBalances').mockResolvedValue([
      {
        hotelId: 7,
        hotelName: 'Jimma Grand Hotel',
        city: 'Jimma',
        pendingBalance: 300,
        paidTotal: 500,
        waivedTotal: 0,
        pendingCount: 3,
        paidCount: 5,
        waivedCount: 0,
      },
    ]);
    vi.spyOn(adminApi, 'listCommissions').mockResolvedValue({
      platformSummary: { pendingBalance: 300, paidTotal: 500, waivedTotal: 0, totalCommission: 800, currency: 'ETB' },
      total: 0,
      page: 1,
      limit: 50,
      totalPages: 1,
      records: [],
    });
    vi.spyOn(adminApi, 'listSettlements').mockResolvedValue({
      total: 0,
      page: 1,
      limit: 50,
      totalPages: 1,
      settlements: [],
    });
    const settleSpy = vi.spyOn(adminApi, 'settleHotelCommissions').mockResolvedValue({
      hotelId: 7,
      settledCount: 3,
      settledRecordIds: [1, 2, 3],
      settledAmount: 300,
      remainingPendingBalance: 0,
      currency: 'ETB',
      settlementRef: 'SETTLE-2026-01',
      settledAt: '2026-11-25T12:00:00Z',
    });

    renderWithProviders(<AdminCommissionsPage />);

    expect(await screen.findByText('Jimma Grand Hotel')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Settle Balance' }));

    fireEvent.change(screen.getByPlaceholderText('SETTLE-2026-001'), {
      target: { value: 'SETTLE-2026-01' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Settle Balance' })[0]);

    expect(await screen.findByText('Settle Hotel Commissions')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(settleSpy).toHaveBeenCalledWith(7, {
        amount: 300,
        settlementRef: 'SETTLE-2026-01',
        notes: undefined,
      });
    });
  });

  it('displays audit logs and handles API errors gracefully', async () => {
    vi.spyOn(adminApi, 'listAuditLogs')
      .mockRejectedValueOnce(new ApiClientError('Audit service unavailable', 503))
      .mockResolvedValueOnce({
        total: 1,
        page: 1,
        limit: 20,
        totalPages: 1,
        logs: [
          {
            id: 77,
            userId: 1,
            action: 'commission.settled',
            entityType: 'PlatformFeeRecord',
            entityId: 12,
            oldValues: { status: 'PENDING' },
            newValues: { status: 'PAID' },
            ipAddress: '127.0.0.1',
            createdAt: '2026-11-25T12:00:00Z',
            user: { id: 1, email: 'admin@jimma.et', role: 'SUPER_ADMIN', firstName: 'Super', lastName: 'Admin' },
          },
        ],
      });

    renderWithProviders(<AdminAuditLogsPage />);

    expect(await screen.findByText('Audit service unavailable')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));

    expect(await screen.findByText('commission.settled')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Inspect' }));
    expect(await screen.findByText('Previous Values')).toBeTruthy();
  });
});
