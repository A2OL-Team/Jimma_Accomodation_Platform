import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LocaleProvider } from '@/i18n/LocaleContext';
import { AuthProvider } from '@/context/AuthContext';
import LookupPage from '@/app/lookup/page';
import MyReservationsPage from '@/app/my-reservations/page';
import { publicApi } from '@/services/public-api';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { Reservation } from '@/types/reservation';

let currentSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/lookup',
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

const sampleReservation: Reservation = {
  id: 21,
  uuid: 'res-21',
  hotelId: 1,
  userId: 5,
  bookingRef: 'JIMM-LOOKUP99',
  bookingType: 'ONLINE',
  checkInDate: '2026-12-10T00:00:00.000Z',
  checkOutDate: '2026-12-12T00:00:00.000Z',
  nights: 2,
  adultCount: 1,
  childCount: 0,
  status: 'PENDING_PAYMENT',
  accommodationSubtotal: 1500,
  platformFeeAmount: 100,
  totalAmount: 1500,
  currency: 'ETB',
  specialRequests: null,
  expiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
  createdAt: new Date().toISOString(),
  hotel: {
    id: 1,
    name: 'Jimma Palace Hotel',
    city: 'Jimma',
    contactPhone: '+251911000001',
    contactEmail: 'info@jimmapalace.et',
  },
  allocations: [
    {
      id: 1,
      allocationMode: 'ENTIRE_ROOM',
      roomId: 10,
      bedId: null,
      room: { id: 10, roomNumber: '202', roomType: 'DOUBLE' },
      bed: null,
    },
  ],
  payments: [],
};

describe('Public booking lookup & authenticated guest reservations', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    currentSearchParams = new URLSearchParams();
    document.cookie = 'NEXT_LOCALE=en; path=/';
  });

  it('looks up reservation and allows contact-verified cancellation', async () => {
    vi.mocked(apiClient.get).mockRejectedValue(new ApiClientError('Unauthorized', 401));
    vi.spyOn(publicApi, 'lookupReservation').mockResolvedValue(sampleReservation);
    const cancelSpy = vi
      .spyOn(publicApi, 'cancelReservation')
      .mockResolvedValue({ ...sampleReservation, status: 'CANCELLED' });

    renderWithProviders(<LookupPage />);

    fireEvent.change(screen.getByLabelText('Booking Reference'), {
      target: { value: 'JIMM-LOOKUP99' },
    });
    fireEvent.change(screen.getByLabelText('Email or Phone Number'), {
      target: { value: '0911223344' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Find Booking' }));

    expect(await screen.findByText('Reservation Details')).toBeTruthy();
    expect(screen.getByText('Jimma Palace Hotel (Jimma)')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Cancellation Reason'), {
      target: { value: 'Plans changed' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel Reservation' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(cancelSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Your reservation has been cancelled.')).toBeTruthy();
  });

  it('lists authenticated guest reservations and cancels an eligible booking', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      id: 5,
      uuid: 'u-5',
      email: 'guest@example.com',
      phone: null,
      firstName: 'Chaltu',
      lastName: 'Tadesse',
      role: 'GUEST',
      hotelId: null,
      locale: 'en',
      isActive: true,
      permissions: [],
    });

    const listSpy = vi.spyOn(publicApi, 'listMyReservations').mockResolvedValue({
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
      reservations: [sampleReservation],
    });
    const cancelSpy = vi
      .spyOn(publicApi, 'cancelReservation')
      .mockResolvedValue({ ...sampleReservation, status: 'CANCELLED' });

    renderWithProviders(<MyReservationsPage />);

    expect(await screen.findByText('JIMM-LOOKUP99')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.change(screen.getByLabelText('Cancellation Reason'), {
      target: { value: 'Unable to travel' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(cancelSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(2));
  });
});
