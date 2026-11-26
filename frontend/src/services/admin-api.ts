import { apiClient } from '@/lib/api-client';
import type { UserRole } from '@/types/auth';
import type { Hotel } from '@/types/hotel';
import type { FeeSettlementStatus, PaymentMethod, PaymentStatus } from '@/types/payment';
import type { BookingType, Reservation, ReservationStatus } from '@/types/reservation';
import type {
  AdminAuditLogItem,
  AdminAuditLogsResponse,
  AdminCommissionsResponse,
  AdminDashboardData,
  AdminHotelBalance,
  AdminPaymentReportResponse,
  AdminReservationReportResponse,
  AdminSettlementsResponse,
  AdminUserItem,
  AdminUsersResponse,
  CreateHotelPayload,
  CreateManagerPayload,
  SettleHotelCommissionsPayload,
  SettleHotelCommissionsResult,
  UpdateManagerPayload,
} from '@/types/admin';

export const adminApi = {
  // Dashboard
  getDashboard() {
    return apiClient.get<AdminDashboardData>('/admin/dashboard');
  },

  // Hotels
  listHotels() {
    return apiClient.get<Hotel[]>('/hotels');
  },

  createHotel(payload: CreateHotelPayload) {
    return apiClient.post<Hotel>('/hotels', payload);
  },

  setHotelApproval(hotelId: number, isApproved: boolean) {
    return apiClient.patch<Hotel>(`/hotels/${hotelId}/approval`, { isApproved });
  },

  setHotelActive(hotelId: number, isActive: boolean) {
    return apiClient.patch<Hotel>(`/hotels/${hotelId}/status`, { isActive });
  },

  // Users & Managers
  listUsers(params?: {
    role?: UserRole;
    hotelId?: number;
    isActive?: 'true' | 'false';
    page?: number;
    limit?: number;
  }) {
    return apiClient.get<AdminUsersResponse>('/admin/users', { params });
  },

  createHotelManager(payload: CreateManagerPayload) {
    return apiClient.post<AdminUserItem>('/admin/users/manager', payload);
  },

  updateHotelManager(userId: number, payload: UpdateManagerPayload) {
    return apiClient.patch<AdminUserItem>(`/admin/users/manager/${userId}`, payload);
  },

  setUserActive(userId: number, isActive: boolean) {
    return apiClient.patch<AdminUserItem>(`/admin/users/${userId}/status`, { isActive });
  },

  // Reservations
  listReservations(params?: {
    hotelId?: number;
    status?: ReservationStatus;
    bookingType?: BookingType;
    checkInDate?: string;
    checkOutDate?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    return apiClient.get<{
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      reservations: Reservation[];
    }>('/admin/reservations', { params });
  },

  sweepExpiredReservations() {
    return apiClient.post<{ sweptCount?: number; message?: string }>('/admin/reservations/sweep-expired');
  },

  // Commissions & Settlements
  listCommissions(params?: {
    hotelId?: number;
    status?: FeeSettlementStatus;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    return apiClient.get<AdminCommissionsResponse>('/admin/commissions', { params });
  },

  getHotelBalances() {
    return apiClient.get<AdminHotelBalance[]>('/admin/commissions/balances');
  },

  listSettlements(params?: {
    hotelId?: number;
    status?: FeeSettlementStatus;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    return apiClient.get<AdminSettlementsResponse>('/admin/commissions/settlements', { params });
  },

  settleHotelCommissions(hotelId: number, payload: SettleHotelCommissionsPayload) {
    return apiClient.post<SettleHotelCommissionsResult>(
      `/admin/commissions/hotels/${hotelId}/settle`,
      payload
    );
  },

  waiveCommission(feeId: number, reason: string) {
    return apiClient.patch(`/admin/commissions/${feeId}/waive`, { reason });
  },

  // Reports
  getReservationReport(params?: {
    hotelId?: number;
    fromDate?: string;
    toDate?: string;
    status?: ReservationStatus;
    bookingType?: BookingType;
    page?: number;
    limit?: number;
  }) {
    return apiClient.get<AdminReservationReportResponse>('/admin/reports/reservations', { params });
  },

  getPaymentReport(params?: {
    hotelId?: number;
    fromDate?: string;
    toDate?: string;
    status?: PaymentStatus;
    method?: PaymentMethod;
    page?: number;
    limit?: number;
  }) {
    return apiClient.get<AdminPaymentReportResponse>('/admin/reports/payments', { params });
  },

  // Audit Logs
  listAuditLogs(params?: {
    actorUserId?: number;
    action?: string;
    entityType?: string;
    entityId?: number;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    return apiClient.get<AdminAuditLogsResponse>('/admin/audit-logs', { params });
  },

  getAuditLogById(id: number) {
    return apiClient.get<AdminAuditLogItem>(`/admin/audit-logs/${id}`);
  },
};
