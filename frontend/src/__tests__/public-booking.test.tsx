import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LocaleProvider } from '@/i18n/LocaleContext';
import { AuthProvider } from '@/context/AuthContext';
import HotelsPage from '@/app/hotels/page';
import HotelDetailsPage from '@/app/hotels/[hotelId]/page';
import BookHotelPage from '@/app/book/[hotelId]/page';
import { HoldCountdown } from '@/components/public/HoldCountdown';
import { PaymentProofForm } from '@/components/public/PaymentProofForm';
import { publicApi } from '@/services/public-api';
import { ApiClientError } from '@/lib/api-client';

const pushMock = vi.fn();
let currentSearchParams = new URLSearchParams();
let currentParams: Record<string, string> = { hotelId: '1' };

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => '/hotels',
  useSearchParams: () => currentSearchParams,
  useParams: () => currentParams,
}));

vi.mock('@/lib/api-client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api-client')>('@/lib/api-client');
  return {
    ...actual,
    apiClient: {
      get: vi.fn().mockRejectedValue(new actual.ApiClientError('Unauthorized', 401)),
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

const sampleHotel = {
  id: 1,
  uuid: 'h-1',
  name: 'Jimma Palace Hotel',
  slug: 'jimma-palace-hotel',
  city: 'Jimma',
  subCity: 'Hermata',
  woreda: null,
  latitude: null,
  longitude: null,
  starRating: 4,
  contactPhone: '+251911000001',
  contactEmail: 'info@jimmapalace.et',
  isActive: true,
  isApproved: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  translations: [
    {
      id: 1,
      hotelId: 1,
      locale: 'en' as const,
      name: 'Jimma Palace Hotel',
      description: 'Comfortable stay in central Jimma.',
      addressText: 'Main Street',
      amenities: '["WiFi","Breakfast"]',
    },
    {
      id: 2,
      hotelId: 1,
      locale: 'am' as const,
      name: 'ጅማ ፓላስ ሆቴል',
      description: 'በጅማ መሃል ምቹ ማረፊያ።',
      addressText: 'ዋና መንገድ',
      amenities: '["WiFi"]',
    },
  ],
  images: [],
};

const sampleAvailability = {
  hotelId: 1,
  name: 'Jimma Palace Hotel',
  slug: 'jimma-palace-hotel',
  city: 'Jimma',
  starRating: 4,
  checkIn: '2026-12-01',
  checkOut: '2026-12-03',
  nights: 2,
  rooms: [
    {
      roomId: 10,
      roomNumber: '101',
      roomType: 'DORMITORY' as const,
      floor: 1,
      maxOccupancy: 4,
      basePricePerNight: 1200,
      allowBedBooking: true,
      amenities: ['WiFi'],
      entireRoomAvailable: true,
      entireRoomStayPrice: 2400,
      availableBeds: [
        {
          bedId: 101,
          label: 'Bed A',
          bedType: 'SINGLE' as const,
          pricePerNight: 350,
          stayPrice: 700,
        },
      ],
    },
  ],
};

describe('Public hotels, availability, booking, payment proof & countdown', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    pushMock.mockReset();
    currentSearchParams = new URLSearchParams();
    currentParams = { hotelId: '1' };
    document.cookie = 'NEXT_LOCALE=en; path=/';
  });

  it('renders public hotel listing and supports locale switching', async () => {
    vi.spyOn(publicApi, 'listHotels').mockResolvedValue([sampleHotel]);

    renderWithProviders(<HotelsPage />);

    expect(await screen.findByText('Jimma Palace Hotel')).toBeTruthy();

    const localeSelect = screen.getByLabelText('Language');
    fireEvent.change(localeSelect, { target: { value: 'am' } });

    expect(await screen.findByText('ጅማ ፓላስ ሆቴል')).toBeTruthy();
  });

  it('validates availability date order on hotel listing', async () => {
    vi.spyOn(publicApi, 'listHotels').mockResolvedValue([sampleHotel]);
    const availSpy = vi.spyOn(publicApi, 'searchAvailability').mockResolvedValue([]);

    renderWithProviders(<HotelsPage />);
    await screen.findByText('Jimma Palace Hotel');

    const checkInInput = screen.getByLabelText('Check-in Date');
    const checkOutInput = screen.getByLabelText('Check-out Date');
    fireEvent.change(checkInInput, { target: { value: '2026-12-05' } });
    fireEvent.change(checkOutInput, { target: { value: '2026-12-03' } });

    fireEvent.click(screen.getByRole('button', { name: 'Search Availability' }));

    expect(
      await screen.findByText('Check-out date must be later than check-in date.')
    ).toBeTruthy();
    expect(availSpy).not.toHaveBeenCalled();
  });

  it('displays hotel details and allows selecting ENTIRE_ROOM or BED', async () => {
    vi.spyOn(publicApi, 'getHotel').mockResolvedValue(sampleHotel);
    vi.spyOn(publicApi, 'searchAvailability').mockResolvedValue([sampleAvailability]);

    renderWithProviders(<HotelDetailsPage />);

    expect(await screen.findByText('Jimma Palace Hotel')).toBeTruthy();
    expect(await screen.findByText('Bed A')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(screen.getByText('Selected for Booking (1)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Entire Room' }));
    expect(screen.getByText('Selected for Booking (1)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Continue to Reservation' }));
    expect(pushMock).toHaveBeenCalledWith(expect.stringContaining('/book/1?'));
  });

  it('validates guest form, creates reservation, and handles failed submission', async () => {
    currentSearchParams = new URLSearchParams({
      checkIn: '2026-12-01',
      checkOut: '2026-12-03',
      adultCount: '1',
      allocations: encodeURIComponent(
        JSON.stringify([{ roomId: 10, allocationMode: 'BED', bedId: 101 }])
      ),
    });

    vi.spyOn(publicApi, 'getHotel').mockResolvedValue(sampleHotel);
    vi.spyOn(publicApi, 'searchAvailability').mockResolvedValue([sampleAvailability]);

    const createSpy = vi
      .spyOn(publicApi, 'createOnlineReservation')
      .mockRejectedValueOnce(new ApiClientError('Selected bed is no longer available', 409))
      .mockResolvedValueOnce({
        id: 55,
        uuid: 'res-55',
        hotelId: 1,
        userId: null,
        bookingRef: 'JIMM-TEST1234',
        bookingType: 'ONLINE',
        checkInDate: '2026-12-01T00:00:00.000Z',
        checkOutDate: '2026-12-03T00:00:00.000Z',
        nights: 2,
        adultCount: 1,
        childCount: 0,
        status: 'PENDING_PAYMENT',
        accommodationSubtotal: 700,
        platformFeeAmount: 100,
        totalAmount: 700,
        currency: 'ETB',
        specialRequests: null,
        expiresAt: new Date(Date.now() + 25 * 60 * 1000).toISOString(),
        createdAt: new Date().toISOString(),
        hotel: {
          id: 1,
          name: 'Jimma Palace Hotel',
          city: 'Jimma',
          contactPhone: '+251911000001',
          contactEmail: 'info@jimmapalace.et',
        },
      });

    renderWithProviders(<BookHotelPage />);

    await screen.findByText('Primary Guest Information');

    fireEvent.change(screen.getByLabelText('First Name'), { target: { value: 'Abebe' } });
    fireEvent.change(screen.getByLabelText('Last Name'), { target: { value: 'Bikila' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByText('Please provide either a valid email address or phone number.')
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Phone Number'), { target: { value: '0911223344' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Review Your Reservation')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Reservation' }));
    expect(await screen.findByText('Selected bed is no longer available')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Reservation' }));
    const bookingRefEl = await screen.findByTestId('booking-ref');
    expect(bookingRefEl.textContent).toContain('JIMM-TEST1234');
    expect(screen.getByTestId('hold-timer')).toBeTruthy();
    expect(createSpy).toHaveBeenCalledTimes(2);
  });

  it('renders expired payment hold warning when expiresAt is in the past', () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    renderWithProviders(<HoldCountdown expiresAt={past} />);
    expect(
      screen.getByText(
        'Your 30-minute payment hold has expired. Inventory is no longer guaranteed; please check availability again.'
      )
    ).toBeTruthy();
  });

  it('submits payment proof via FormData', async () => {
    const proofSpy = vi.spyOn(publicApi, 'submitPaymentProof').mockResolvedValue({
      paymentId: 9,
      uuid: 'pay-9',
      status: 'SUBMITTED',
      amount: 700,
      currency: 'ETB',
      referenceNumber: 'TXN-998877',
      paidAt: null,
      reservationStatus: 'PENDING_VERIFICATION',
      hasReceipt: true,
    });

    renderWithProviders(
      <PaymentProofForm initialBookingRef="JIMM-TEST1234" initialContact="0911223344" />
    );

    fireEvent.change(screen.getByLabelText('Transaction Reference Number'), {
      target: { value: 'TXN-998877' },
    });
    const file = new File(['dummy'], 'receipt.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText(/Payment Receipt/), {
      target: { files: [file] },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Submit Payment Proof' }));

    await waitFor(() => expect(proofSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Payment Proof Submitted')).toBeTruthy();
  });
});
