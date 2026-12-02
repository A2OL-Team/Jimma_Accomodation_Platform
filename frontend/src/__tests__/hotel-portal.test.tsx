import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthProvider } from '@/context/AuthContext';
import { LocaleProvider } from '@/i18n/LocaleContext';
import HotelPortalLayout from '@/app/hotel/layout';
import HotelDashboardPage from '@/app/hotel/page';
import HotelReservationsPage from '@/app/hotel/reservations/page';
import ManualReservationPage from '@/app/hotel/reservations/manual/page';
import HotelPaymentsPage from '@/app/hotel/payments/page';
import HotelInventoryPage from '@/app/hotel/inventory/page';
import HotelStaffPage from '@/app/hotel/staff/page';
import HotelSettingsPage from '@/app/hotel/settings/page';
import HotelDetailsPage from '@/app/hotels/[hotelId]/page';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { hotelApi } from '@/services/hotel-api';
import { publicApi } from '@/services/public-api';
import type { AuthUser } from '@/types/auth';

const replaceMock = vi.fn();
let currentPathname = '/hotel';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  usePathname: () => currentPathname,
  useParams: () => ({ hotelId: '7' }),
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

const managerUser: AuthUser = {
  id: 2,
  uuid: 'mgr-2',
  email: 'mgr@hotel7.et',
  role: 'HOTEL_MANAGER',
  hotelId: 7,
  firstName: 'Manager',
  lastName: 'Seven',
  locale: 'en',
  isActive: true,
};

const staffUserLimited: AuthUser = {
  id: 3,
  uuid: 'stf-3',
  email: 'staff@hotel7.et',
  role: 'HOTEL_STAFF',
  hotelId: 7,
  permissions: ['VIEW_RESERVATIONS', 'MANAGE_CHECKIN'],
  firstName: 'Staff',
  lastName: 'Seven',
  locale: 'en',
  isActive: true,
};

const guestUser: AuthUser = {
  id: 9,
  uuid: 'gst-9',
  email: 'guest@jimma.et',
  role: 'GUEST',
  locale: 'en',
  isActive: true,
};

describe('Hotel Manager and Hotel Staff Portal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    replaceMock.mockReset();
    currentPathname = '/hotel';
    document.cookie = 'NEXT_LOCALE=en; path=/';
  });

  it('redirects GUEST users away from /hotel layout', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(guestUser);

    renderWithProviders(
      <HotelPortalLayout>
        <div>Secret Hotel Content</div>
      </HotelPortalLayout>
    );

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/my-reservations'));
    expect(screen.queryByText('Secret Hotel Content')).toBeNull();
  });

  it('loads manager dashboard scoped to assigned hotelId', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(managerUser);
    const dashSpy = vi.spyOn(hotelApi, 'getDashboard').mockResolvedValue({
      dateRange: { startDate: '2026-11-26', endDate: '2026-11-27' },
      inventory: {
        totalRooms: 10,
        activeRooms: 9,
        inactiveRooms: 1,
        maintenanceRooms: 0,
        availableRooms: 6,
        reservedRooms: 3,
        totalBeds: 4,
        availableBeds: 3,
        reservedBeds: 1,
        occupancyRate: 33.33,
        bedOccupancyRate: 25,
      },
      reservations: { total: 12, confirmed: 8, byStatus: {}, byBookingType: {} },
      payments: { pendingVerifications: 2 },
      commissions: { pendingBalance: 300, paidTotal: 500, waivedTotal: 0, currency: 'ETB' },
      recentReservations: [],
    });

    renderWithProviders(<HotelDashboardPage />);

    expect(await screen.findByText('6 / 10')).toBeTruthy();
    expect(screen.getByText('33.33%')).toBeTruthy();
    expect(dashSpy).toHaveBeenCalledWith(7);
  });

  it('blocks HOTEL_STAFF from manager-only staff management page', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(staffUserLimited);
    const staffSpy = vi.spyOn(hotelApi, 'listStaff');

    renderWithProviders(<HotelStaffPage />);

    expect(
      await screen.findByText('You do not have permission to view this section.')
    ).toBeTruthy();
    expect(staffSpy).not.toHaveBeenCalled();
  });

  it('filters reservations and checks in a confirmed reservation', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(staffUserLimited);
    vi.spyOn(hotelApi, 'listReservations').mockResolvedValue({
      total: 1,
      page: 1,
      limit: 15,
      totalPages: 1,
      reservations: [
        {
          id: 44,
          uuid: 'r-44',
          hotelId: 7,
          userId: null,
          bookingRef: 'JIMM-RES44',
          bookingType: 'ONLINE',
          checkInDate: '2026-11-26T00:00:00.000Z',
          checkOutDate: '2026-11-28T00:00:00.000Z',
          nights: 2,
          adultCount: 1,
          childCount: 0,
          status: 'CONFIRMED',
          accommodationSubtotal: 2000,
          platformFeeAmount: 100,
          totalAmount: 2000,
          currency: 'ETB',
          specialRequests: null,
          expiresAt: null,
          createdAt: '2026-11-25T00:00:00.000Z',
          guests: [{ id: 1, firstName: 'Sena', lastName: 'Bekele', email: null, phone: '0911', isPrimary: true }],
        },
      ],
    });
    const statusSpy = vi.spyOn(hotelApi, 'updateReservationStatus').mockResolvedValue({} as never);

    renderWithProviders(<HotelReservationsPage />);

    expect(await screen.findByText('JIMM-RES44')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check In' }));

    await waitFor(() =>
      expect(statusSpy).toHaveBeenCalledWith(7, 44, { status: 'CHECKED_IN' })
    );
  });

  it('creates a WALK_IN manual reservation using live availability', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(managerUser);
    vi.spyOn(publicApi, 'searchAvailability').mockResolvedValue([
      {
        hotelId: 7,
        name: 'Hotel Seven',
        slug: 'hotel-seven',
        city: 'Jimma',
        starRating: 4,
        checkIn: '2026-11-26',
        checkOut: '2026-11-27',
        nights: 1,
        rooms: [
          {
            roomId: 12,
            roomNumber: '105',
            roomType: 'DOUBLE',
            floor: 1,
            maxOccupancy: 2,
            basePricePerNight: 1500,
            allowBedBooking: false,
            amenities: [],
            entireRoomAvailable: true,
            entireRoomStayPrice: 1500,
            availableBeds: [],
          },
        ],
      },
    ]);
    const manualSpy = vi.spyOn(hotelApi, 'createManualReservation').mockResolvedValue({
      id: 91,
      uuid: 'r-91',
      hotelId: 7,
      userId: null,
      bookingRef: 'JIMM-WALK91',
      bookingType: 'WALK_IN',
      checkInDate: '2026-11-26T00:00:00.000Z',
      checkOutDate: '2026-11-27T00:00:00.000Z',
      nights: 1,
      adultCount: 1,
      childCount: 0,
      status: 'CONFIRMED',
      accommodationSubtotal: 1500,
      platformFeeAmount: 0,
      totalAmount: 1500,
      currency: 'ETB',
      specialRequests: null,
      expiresAt: null,
      createdAt: '2026-11-26T00:00:00.000Z',
    });

    renderWithProviders(<ManualReservationPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Load Available Inventory' }));
    fireEvent.click(await screen.findByRole('button', { name: /Entire Room/ }));

    fireEvent.change(screen.getByLabelText('First Name'), { target: { value: 'Tola' } });
    fireEvent.change(screen.getByLabelText('Last Name'), { target: { value: 'Feyisa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Manual Booking' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(manualSpy).toHaveBeenCalledWith(7, expect.objectContaining({ bookingType: 'WALK_IN' })));
    expect(await screen.findByText('JIMM-WALK91')).toBeTruthy();
  });

  it('loads PENDING payments by default, hides receipt action when hasReceipt=false, views receipt when hasReceipt=true, and handles receipt errors', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(managerUser);
    const listPaySpy = vi.spyOn(hotelApi, 'listPayments').mockResolvedValue({
      total: 2,
      page: 1,
      limit: 25,
      totalPages: 1,
      payments: [
        {
          id: 30,
          uuid: 'p-30',
          reservationId: 44,
          amount: 2000,
          currency: 'ETB',
          method: 'TELEBIRR',
          status: 'PENDING',
          referenceNumber: 'TXN-30',
          hasReceipt: true,
          paidAt: null,
          rejectionReason: null,
          createdAt: '2026-11-26T00:00:00.000Z',
          reservation: {
            id: 44,
            bookingRef: 'JIMM-PAY30',
            status: 'PENDING_VERIFICATION',
            checkInDate: '2026-11-26T00:00:00.000Z',
            checkOutDate: '2026-11-28T00:00:00.000Z',
            totalAmount: 2000,
          },
        },
        {
          id: 31,
          uuid: 'p-31',
          reservationId: 45,
          amount: 1000,
          currency: 'ETB',
          method: 'CASH',
          status: 'PENDING',
          referenceNumber: 'TXN-31',
          hasReceipt: false,
          paidAt: null,
          rejectionReason: null,
          createdAt: '2026-11-26T00:00:00.000Z',
          reservation: {
            id: 45,
            bookingRef: 'JIMM-PAY31',
            status: 'PENDING_VERIFICATION',
            checkInDate: '2026-11-26T00:00:00.000Z',
            checkOutDate: '2026-11-28T00:00:00.000Z',
            totalAmount: 1000,
          },
        },
      ],
    });
    const verifySpy = vi.spyOn(hotelApi, 'verifyPayment').mockResolvedValue({} as never);
    const receiptSpy = vi
      .spyOn(hotelApi, 'fetchReceiptBlob')
      .mockRejectedValueOnce(new ApiClientError('Receipt file not found', 404))
      .mockResolvedValueOnce(new Blob(['img'], { type: 'image/png' }));

    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:receipt-url');
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    renderWithProviders(<HotelPaymentsPage />);

    expect(await screen.findByText('JIMM-PAY30')).toBeTruthy();
    expect(screen.getByText('JIMM-PAY31')).toBeTruthy();
    expect(listPaySpy).toHaveBeenCalledWith(7, { status: 'PENDING', page: 1, limit: 25 });

    // Only one View Receipt button (for payment 30 where hasReceipt=true)
    const receiptButtons = screen.getAllByRole('button', { name: 'View Receipt' });
    expect(receiptButtons).toHaveLength(1);

    // First click fails and displays error
    fireEvent.click(receiptButtons[0]);
    expect(await screen.findByText('Receipt file not found')).toBeTruthy();

    // Second click succeeds and opens blob URL
    fireEvent.click(receiptButtons[0]);
    await waitFor(() => expect(receiptSpy).toHaveBeenCalledWith(7, 30));
    await waitFor(() => expect(createUrlSpy).toHaveBeenCalled());
    expect(openSpy).toHaveBeenCalledWith('blob:receipt-url', '_blank', 'noopener,noreferrer');

    // Verify first payment
    fireEvent.click(screen.getAllByRole('button', { name: 'Verify Payment' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(verifySpy).toHaveBeenCalledWith(7, 30));
  });

  it('requests inactive rooms in inventory and allows reactivating an inactive room', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(managerUser);
    const listRoomsSpy = vi.spyOn(hotelApi, 'listRooms').mockResolvedValue([
      {
        id: 12,
        uuid: 'rm-12',
        hotelId: 7,
        roomNumber: '105',
        roomType: 'DOUBLE',
        floor: 1,
        maxOccupancy: 2,
        basePricePerNight: 1500,
        allowBedBooking: false,
        isActive: true,
        amenitiesJson: null,
        beds: [],
      },
      {
        id: 13,
        uuid: 'rm-13',
        hotelId: 7,
        roomNumber: '106',
        roomType: 'SINGLE',
        floor: 1,
        maxOccupancy: 1,
        basePricePerNight: 900,
        allowBedBooking: false,
        isActive: false,
        amenitiesJson: null,
        beds: [],
      },
    ]);
    vi.spyOn(hotelApi, 'listMaintenanceBlocks').mockResolvedValue([]);
    const toggleSpy = vi.spyOn(hotelApi, 'setRoomActive').mockResolvedValue({} as never);

    renderWithProviders(<HotelInventoryPage />);

    expect((await screen.findAllByText('Double Room #105')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Single Room #106')).length).toBeGreaterThan(0);
    expect(listRoomsSpy).toHaveBeenCalledWith(7, true);
    expect(screen.getByText('Inactive')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

    await waitFor(() => expect(toggleSpy).toHaveBeenCalledWith(7, 13, true));
  });

  it('handles API error cleanly when reservation list fails', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(managerUser);
    vi.spyOn(hotelApi, 'listReservations').mockRejectedValue(
      new ApiClientError('Forbidden', 403)
    );

    renderWithProviders(<HotelReservationsPage />);

    expect(await screen.findByText('Forbidden')).toBeTruthy();
  });

  it('does not show inactive rooms as bookable in public hotel availability', async () => {
    vi.mocked(apiClient.get).mockRejectedValueOnce(new ApiClientError('Unauthorized', 401));
    vi.spyOn(publicApi, 'getHotel').mockResolvedValue({
      id: 7,
      uuid: 'h-7',
      name: 'Hotel Seven',
      slug: 'hotel-seven',
      city: 'Jimma',
      subCity: null,
      woreda: null,
      latitude: null,
      longitude: null,
      starRating: 4,
      contactPhone: null,
      contactEmail: null,
      isActive: true,
      isApproved: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      translations: [],
      images: [],
    });
    vi.spyOn(publicApi, 'searchAvailability').mockResolvedValue([]);

    renderWithProviders(<HotelDetailsPage />);

    expect(
      await screen.findByText(
        'No rooms or beds match your selected dates and filters. Try adjusting your dates.'
      )
    ).toBeTruthy();
    const proceedBtn = screen.getByRole('button', { name: 'Continue to Reservation' }) as HTMLButtonElement;
    expect(proceedBtn.disabled).toBe(true);
  });

  it('renders styled hotel image upload button, validates file type, shows filename, and uploads', async () => {
    currentPathname = '/hotel/settings';
    vi.mocked(apiClient.get).mockResolvedValueOnce(managerUser);
    vi.spyOn(hotelApi, 'getHotelProfile').mockResolvedValue({
      id: 7,
      uuid: 'h-7',
      name: 'Hotel Seven',
      slug: 'hotel-seven',
      city: 'Jimma',
      subCity: null,
      woreda: null,
      latitude: null,
      longitude: null,
      starRating: 4,
      contactPhone: null,
      contactEmail: null,
      isActive: true,
      isApproved: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      translations: [],
      images: [],
    });
    vi.spyOn(hotelApi, 'listPaymentAccounts').mockResolvedValue([]);
    const uploadSpy = vi.spyOn(hotelApi, 'uploadHotelImage').mockResolvedValue({} as never);

    renderWithProviders(<HotelSettingsPage />);

    expect(await screen.findByText('Choose Image')).toBeTruthy();
    expect(screen.getByText('No image selected')).toBeTruthy();

    const fileInput = document.getElementById('hotel-image-upload') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    // Invalid file type rejected cleanly
    const invalidFile = new File(['hello'], 'doc.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [invalidFile] } });
    expect(await screen.findByText('Please upload a JPG, PNG, or WebP image.')).toBeTruthy();
    expect(uploadSpy).not.toHaveBeenCalled();

    // Valid JPEG file accepted, filename displayed, and uploaded
    const validFile = new File(['fake-jpeg'], 'hotel-front.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    expect(screen.getByText('hotel-front.jpg')).toBeTruthy();
    await waitFor(() => expect(uploadSpy).toHaveBeenCalledWith(7, validFile));
  });

  it('validates and creates Bank Transfer payment account details in HotelSettingsPage', async () => {
    currentPathname = '/hotel/settings';
    vi.mocked(apiClient.get).mockResolvedValueOnce(managerUser);
    vi.spyOn(hotelApi, 'getHotelProfile').mockResolvedValue({
      id: 7,
      uuid: 'h-7',
      name: 'Hotel Seven',
      slug: 'hotel-seven',
      city: 'Jimma',
      subCity: null,
      woreda: null,
      latitude: null,
      longitude: null,
      starRating: 4,
      contactPhone: null,
      contactEmail: null,
      isActive: true,
      isApproved: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      translations: [],
      images: [],
    });
    vi.spyOn(hotelApi, 'listPaymentAccounts').mockResolvedValue([]);
    const createAccountSpy = vi
      .spyOn(hotelApi, 'createPaymentAccount')
      .mockResolvedValue({
        id: 21,
        hotelId: 7,
        provider: 'BANK_TRANSFER',
        accountName: 'Hotel Seven PLC',
        accountNumber: '100088997766',
        bankName: 'Commercial Bank of Ethiopia',
        isActive: true,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      });

    renderWithProviders(<HotelSettingsPage />);

    expect(
      await screen.findByText(/No payment accounts configured yet/i)
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Provider'), {
      target: { value: 'BANK_TRANSFER' },
    });
    fireEvent.change(screen.getByLabelText('Account Name'), {
      target: { value: 'Hotel Seven PLC' },
    });
    fireEvent.change(screen.getByLabelText('Bank Account Number'), {
      target: { value: '100088997766' },
    });
    fireEvent.change(screen.getByLabelText('Bank Name'), {
      target: { value: 'Commercial Bank of Ethiopia' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add Payment Account' }));

    await waitFor(() =>
      expect(createAccountSpy).toHaveBeenCalledWith(7, {
        provider: 'BANK_TRANSFER',
        accountName: 'Hotel Seven PLC',
        accountNumber: '100088997766',
        bankName: 'Commercial Bank of Ethiopia',
        isActive: true,
      })
    );
  });
});
