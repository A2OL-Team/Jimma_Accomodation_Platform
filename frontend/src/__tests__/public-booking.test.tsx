import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LocaleProvider } from '@/i18n/LocaleContext';
import { AuthProvider } from '@/context/AuthContext';
import HomePage from '@/app/page';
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

  it('displays dynamic Telebirr, CBE Birr, and Bank Transfer account details, copies account number, and shows accommodation-only transfer amount', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const proofSpy = vi.spyOn(publicApi, 'submitPaymentProof').mockResolvedValue({
      paymentId: 12,
      uuid: 'pay-12',
      status: 'SUBMITTED',
      amount: 500,
      currency: 'ETB',
      referenceNumber: 'TXN-556677',
      paidAt: null,
      reservationStatus: 'PENDING_VERIFICATION',
      hasReceipt: true,
    });

    renderWithProviders(
      <PaymentProofForm
        initialBookingRef="JIMM-PAYACCT1"
        initialContact="0911223344"
        hotelName="Jimma Grand Hotel"
        hotelContactPhone="+251471110000"
        accommodationSubtotal={500}
        platformFeeAmount={100}
        totalAmount={600}
        currency="ETB"
        paymentAccounts={[
          {
            id: 101,
            provider: 'TELEBIRR',
            accountName: 'Jimma Grand Hotel',
            accountNumber: '0911998877',
            bankName: null,
          },
          {
            id: 102,
            provider: 'CBE_BIRR',
            accountName: 'Jimma Grand CBE',
            accountNumber: '0922334455',
            bankName: null,
          },
          {
            id: 103,
            provider: 'BANK_TRANSFER',
            accountName: 'Jimma Grand PLC',
            accountNumber: '1000445566778',
            bankName: 'Commercial Bank of Ethiopia',
          },
        ]}
      />
    );

    // Accommodation amount vs Platform fee shown clearly (guest transfers 500 ETB, not 600 ETB)
    expect(screen.getAllByText(/500 ETB/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/100 ETB/)).toBeTruthy();
    expect(screen.getByText(/Transfer to Hotel \(Accommodation Only\)/)).toBeTruthy();

    // Telebirr details displayed initially
    expect(screen.getByText('Jimma Grand Hotel')).toBeTruthy();
    expect(screen.getByText('0911998877')).toBeTruthy();

    // Copy Account Number button works
    fireEvent.click(screen.getByRole('button', { name: 'Copy Account Number' }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith('0911998877'));
    expect(await screen.findByText('Copied!')).toBeTruthy();

    // Switch to CBE Birr -> details update immediately
    const methodSelect = screen.getByLabelText('Payment Method');
    fireEvent.change(methodSelect, { target: { value: 'CBE_BIRR' } });
    expect(screen.getByText('Jimma Grand CBE')).toBeTruthy();
    expect(screen.getByText('0922334455')).toBeTruthy();

    // Switch to Bank Transfer -> bank name, account holder, account number appear
    fireEvent.change(methodSelect, { target: { value: 'BANK_TRANSFER' } });
    expect(screen.getByText('Commercial Bank of Ethiopia')).toBeTruthy();
    expect(screen.getByText('Jimma Grand PLC')).toBeTruthy();
    expect(screen.getByText('1000445566778')).toBeTruthy();

    // Submit proof includes the matching paymentAccountId
    fireEvent.change(screen.getByLabelText('Transaction Reference Number'), {
      target: { value: 'TXN-556677' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Payment Proof' }));

    await waitFor(() =>
      expect(proofSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentMethod: 'BANK_TRANSFER',
          paymentAccountId: 103,
          referenceNumber: 'TXN-556677',
        })
      )
    );
  });

  it('blocks submission when hotel has no configured payment account details', () => {
    const proofSpy = vi.spyOn(publicApi, 'submitPaymentProof');

    renderWithProviders(
      <PaymentProofForm
        initialBookingRef="JIMM-NOACCT1"
        initialContact="0911223344"
        hotelName="Unconfigured Hotel"
        hotelContactPhone="+251471119999"
        accommodationSubtotal={500}
        platformFeeAmount={100}
        totalAmount={600}
        paymentAccounts={[]}
      />
    );

    expect(screen.getByTestId('payment-account-unavailable')).toBeTruthy();
    expect(
      screen.getByText(/has not configured online payment account details yet/i)
    ).toBeTruthy();
    const submitBtn = screen.getByRole('button', {
      name: 'Submit Payment Proof',
    }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
    expect(proofSpy).not.toHaveBeenCalled();
  });

  it('applies accessible hover micro-interactions and reduced-motion support on the homepage', async () => {
    Object.defineProperty(window, 'matchMedia', {
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
      configurable: true,
    });
    vi.spyOn(publicApi, 'listHotels').mockResolvedValue([sampleHotel]);

    renderWithProviders(<HomePage />);

    // 4 feature cards under "Why Book Through YOOYA"
    const featureTitle = screen.getByText('Live Inventory Accuracy');
    const featureCard = featureTitle.closest('div.group');
    expect(featureCard).toBeTruthy();
    expect(featureCard?.className).toContain('hover:-translate-y-1.5');
    expect(featureCard?.className).toContain('hover:scale-[1.015]');
    expect(featureCard?.className).toContain('hover:shadow-lg');
    expect(featureCard?.className).toContain('motion-reduce:transition-none');
    expect(featureCard?.className).toContain('motion-reduce:transform-none');

    // Icon wrapper inside feature card reacts to group hover
    const iconWrapper = featureCard?.querySelector('div.group-hover\\:scale-105');
    expect(iconWrapper).toBeTruthy();

    // 3 process cards under "How Reservation Works"
    const processTitle = screen.getByText('1. Search Real Availability');
    const processCard = processTitle.parentElement;
    expect(processCard?.className).toContain('hover:-translate-y-1');
    expect(processCard?.className).toContain('hover:shadow-md');
    expect(processCard?.className).toContain('motion-reduce:transition-none');

    // Green promotional CTA button has smooth hover interaction while container stays stable
    const eventsCta = screen.getByRole('link', { name: 'Search Stays for Your Dates' });
    expect(eventsCta.className).toContain('hover:scale-[1.02]');
    expect(eventsCta.className).toContain('hover:bg-emerald-50');
    expect(eventsCta.className).toContain('motion-reduce:transition-none');
    const ctaContainer = eventsCta.closest('div.bg-emerald-900');
    expect(ctaContainer?.className).not.toContain('hover:scale');
    expect(ctaContainer?.className).not.toContain('hover:-translate-y');

    // Hero submit button uses updated Button transitions + active/reduced-motion classes
    const searchBtn = screen.getByRole('button', { name: 'Check Availability' });
    expect(searchBtn.className).toContain('transition-all');
    expect(searchBtn.className).toContain('active:scale-[0.98]');
    expect(searchBtn.className).toContain('motion-reduce:transition-none');

    // Featured hotel card loads with card hover lift
    expect(await screen.findByText('Jimma Palace Hotel')).toBeTruthy();
  });
});
