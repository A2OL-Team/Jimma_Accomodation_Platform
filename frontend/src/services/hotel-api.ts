import { apiClient } from '@/lib/api-client';
import type { Locale, StaffPermission } from '@/types/auth';
import type { Hotel, HotelPaymentAccount, HotelPaymentProvider } from '@/types/hotel';
import type { Bed, MaintenanceBlock, Room } from '@/types/inventory';
import type { FeeSettlementStatus, PaymentMethod, PaymentStatus } from '@/types/payment';
import type {
  AllocationInput,
  BookingType,
  GuestInput,
  Reservation,
  ReservationStatus,
} from '@/types/reservation';
import type {
  AuditLogItem,
  CreateBedPayload,
  CreateRoomPayload,
  HotelCommissionsResponse,
  HotelDashboardData,
  HotelPaymentItem,
  HotelReservationsResponse,
  StaffMember,
} from '@/types/portal';

export const hotelApi = {
  // Dashboard & Reports (HOTEL_MANAGER)
  getDashboard(hotelId: number, params?: { startDate?: string; endDate?: string }) {
    return apiClient.get<HotelDashboardData>(`/hotels/${hotelId}/dashboard`, { params });
  },

  getReservationReport(
    hotelId: number,
    params?: {
      fromDate?: string;
      toDate?: string;
      status?: ReservationStatus;
      bookingType?: BookingType;
      page?: number;
      limit?: number;
    }
  ) {
    return apiClient.get<{
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      reservations: Reservation[];
    }>(`/hotels/${hotelId}/reports/reservations`, { params });
  },

  getPaymentReport(
    hotelId: number,
    params?: {
      fromDate?: string;
      toDate?: string;
      status?: PaymentStatus;
      method?: PaymentMethod;
      page?: number;
      limit?: number;
    }
  ) {
    return apiClient.get<{
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      payments: HotelPaymentItem[];
    }>(`/hotels/${hotelId}/reports/payments`, { params });
  },

  listAuditLogs(
    hotelId: number,
    params?: { fromDate?: string; toDate?: string; action?: string; page?: number; limit?: number }
  ) {
    return apiClient.get<{
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      logs: AuditLogItem[];
    }>(`/hotels/${hotelId}/audit-logs`, { params });
  },

  listCommissions(
    hotelId: number,
    params?: {
      status?: FeeSettlementStatus;
      fromDate?: string;
      toDate?: string;
      page?: number;
      limit?: number;
    }
  ) {
    return apiClient.get<HotelCommissionsResponse>(`/hotels/${hotelId}/commissions`, { params });
  },

  // Reservations
  listReservations(
    hotelId: number,
    params?: {
      status?: ReservationStatus;
      bookingType?: BookingType;
      checkInDate?: string;
      checkOutDate?: string;
      search?: string;
      page?: number;
      limit?: number;
    }
  ) {
    return apiClient.get<HotelReservationsResponse>(`/hotels/${hotelId}/reservations`, { params });
  },

  getReservation(hotelId: number, id: number) {
    return apiClient.get<Reservation>(`/hotels/${hotelId}/reservations/${id}`);
  },

  createManualReservation(
    hotelId: number,
    payload: {
      bookingType: 'WALK_IN' | 'PHONE';
      checkInDate: string;
      checkOutDate: string;
      adultCount: number;
      childCount: number;
      specialRequests?: string;
      primaryGuest: GuestInput;
      allocations: AllocationInput[];
    }
  ) {
    return apiClient.post<Reservation>(`/hotels/${hotelId}/reservations/manual`, payload);
  },

  updateReservationStatus(
    hotelId: number,
    reservationId: number,
    payload: {
      status: ReservationStatus;
      rejectionReason?: string;
      cancellationReason?: string;
    }
  ) {
    return apiClient.patch<Reservation>(
      `/hotels/${hotelId}/reservations/${reservationId}/status`,
      payload
    );
  },

  // Payments
  listPayments(hotelId: number, params?: { status?: PaymentStatus; page?: number; limit?: number }) {
    return apiClient.get<{
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      payments: HotelPaymentItem[];
    }>(`/hotels/${hotelId}/payments/awaiting`, { params });
  },

  verifyPayment(hotelId: number, paymentId: number, notes?: string) {
    return apiClient.patch<HotelPaymentItem>(`/hotels/${hotelId}/payments/${paymentId}/verify`, {
      ...(notes ? { notes } : {}),
    });
  },

  rejectPayment(hotelId: number, paymentId: number, rejectionReason: string) {
    return apiClient.patch<HotelPaymentItem>(`/hotels/${hotelId}/payments/${paymentId}/reject`, {
      rejectionReason,
    });
  },

  fetchReceiptBlob(hotelId: number, paymentId: number): Promise<Blob> {
    return apiClient.getBlob(`/hotels/${hotelId}/payments/${paymentId}/receipt`);
  },

  // Inventory: Rooms, Beds, Maintenance
  listRooms(hotelId: number, includeInactive = false) {
    return apiClient.get<Room[]>(`/hotels/${hotelId}/rooms`, {
      params: includeInactive ? { includeInactive: true } : undefined,
    });
  },

  createRoom(hotelId: number, payload: CreateRoomPayload) {
    return apiClient.post<Room>(`/hotels/${hotelId}/rooms`, payload);
  },

  updateRoom(hotelId: number, roomId: number, payload: Partial<CreateRoomPayload> & { isActive?: boolean }) {
    return apiClient.put<Room>(`/hotels/${hotelId}/rooms/${roomId}`, payload);
  },

  setRoomActive(hotelId: number, roomId: number, isActive: boolean) {
    return apiClient.patch<Room>(`/hotels/${hotelId}/rooms/${roomId}/status`, { isActive });
  },

  listBeds(hotelId: number, roomId: number) {
    return apiClient.get<Bed[]>(`/hotels/${hotelId}/rooms/${roomId}/beds`);
  },

  createBed(hotelId: number, roomId: number, payload: CreateBedPayload) {
    return apiClient.post<Bed>(`/hotels/${hotelId}/rooms/${roomId}/beds`, payload);
  },

  updateBed(
    hotelId: number,
    roomId: number,
    bedId: number,
    payload: Partial<CreateBedPayload> & { isActive?: boolean }
  ) {
    return apiClient.put<Bed>(`/hotels/${hotelId}/rooms/${roomId}/beds/${bedId}`, payload);
  },

  listMaintenanceBlocks(hotelId: number) {
    return apiClient.get<MaintenanceBlock[]>(`/hotels/${hotelId}/maintenance`);
  },

  createMaintenanceBlock(
    hotelId: number,
    payload: { roomId: number; startDate: string; endDate: string; reason?: string }
  ) {
    return apiClient.post<MaintenanceBlock>(`/hotels/${hotelId}/maintenance`, payload);
  },

  deleteMaintenanceBlock(hotelId: number, blockId: number) {
    return apiClient.delete(`/hotels/${hotelId}/maintenance/${blockId}`);
  },

  // Hotel Profile, Translations, Images, Payment Accounts
  getHotelProfile(hotelId: number) {
    return apiClient.get<Hotel>(`/hotels/${hotelId}`);
  },

  updateHotelProfile(
    hotelId: number,
    payload: {
      name?: string;
      city?: string;
      subCity?: string;
      woreda?: string;
      starRating?: number;
      contactPhone?: string;
      contactEmail?: string;
    }
  ) {
    return apiClient.put<Hotel>(`/hotels/${hotelId}`, payload);
  },

  upsertTranslation(
    hotelId: number,
    payload: {
      locale: Locale;
      name: string;
      description?: string;
      addressText?: string;
      amenities?: string[];
    }
  ) {
    return apiClient.put(`/hotels/${hotelId}/translations`, payload);
  },

  uploadHotelImage(hotelId: number, file: File, altText?: string, isCover?: boolean) {
    const fd = new FormData();
    fd.append('image', file);
    if (altText) fd.append('altText', altText);
    if (isCover !== undefined) fd.append('isCover', String(isCover));
    return apiClient.post(`/hotels/${hotelId}/images`, fd);
  },

  deleteHotelImage(hotelId: number, imageId: number) {
    return apiClient.delete(`/hotels/${hotelId}/images/${imageId}`);
  },

  setCoverImage(hotelId: number, imageId: number) {
    return apiClient.patch(`/hotels/${hotelId}/images/${imageId}/cover`);
  },

  listPaymentAccounts(hotelId: number) {
    return apiClient.get<HotelPaymentAccount[]>(`/hotels/${hotelId}/payment-accounts`);
  },

  createPaymentAccount(
    hotelId: number,
    payload: {
      provider: HotelPaymentProvider;
      accountName: string;
      accountNumber: string;
      bankName?: string;
      isActive?: boolean;
    }
  ) {
    return apiClient.post<HotelPaymentAccount>(`/hotels/${hotelId}/payment-accounts`, payload);
  },

  updatePaymentAccount(
    hotelId: number,
    accountId: number,
    payload: {
      provider?: HotelPaymentProvider;
      accountName?: string;
      accountNumber?: string;
      bankName?: string;
      isActive?: boolean;
    }
  ) {
    return apiClient.patch<HotelPaymentAccount>(
      `/hotels/${hotelId}/payment-accounts/${accountId}`,
      payload
    );
  },

  // Staff Management (HOTEL_MANAGER only)
  listStaff(hotelId: number) {
    return apiClient.get<StaffMember[]>(`/hotels/${hotelId}/users/staff`);
  },

  createStaff(
    hotelId: number,
    payload: {
      email: string;
      password: string;
      firstName?: string;
      lastName?: string;
      phone?: string;
      permissions: StaffPermission[];
    }
  ) {
    return apiClient.post<StaffMember>(`/hotels/${hotelId}/users/staff`, payload);
  },

  updateStaff(
    hotelId: number,
    userId: number,
    payload: { firstName?: string; lastName?: string; phone?: string | null; locale?: Locale }
  ) {
    return apiClient.patch<StaffMember>(`/hotels/${hotelId}/users/staff/${userId}`, payload);
  },

  setStaffActive(hotelId: number, userId: number, isActive: boolean) {
    return apiClient.patch<StaffMember>(`/hotels/${hotelId}/users/staff/${userId}/status`, {
      isActive,
    });
  },

  updateStaffPermissions(hotelId: number, userId: number, permissions: StaffPermission[]) {
    return apiClient.patch<StaffMember>(`/hotels/${hotelId}/users/staff/${userId}/permissions`, {
      permissions,
    });
  },
};
