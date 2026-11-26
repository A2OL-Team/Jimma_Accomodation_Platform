import type { Locale, StaffPermission, UserRole } from './auth';
import type { FeeSettlementStatus, PaymentMethod, PaymentStatus } from './payment';
import type { BookingType, ReservationStatus } from './reservation';

export interface AdminDashboardData {
  hotels: {
    total: number;
    approved: number;
    pendingApproval: number;
    active: number;
    inactive: number;
  };
  reservations: {
    total: number;
    byStatus: Record<ReservationStatus, number>;
    online: number;
    walkInAndPhone: number;
    cancelled: number;
    expired: number;
  };
  guests: {
    total: number;
  };
  payments: {
    verified: number;
    pendingVerification: number;
  };
  commissions: {
    total: number;
    outstanding: number;
    paid: number;
    waived: number;
    currency: string;
  };
}

export interface CreateHotelPayload {
  name: string;
  slug: string;
  city: string;
  subCity?: string;
  woreda?: string;
  starRating?: number;
  contactPhone?: string;
  contactEmail?: string;
}

export interface AdminUserItem {
  id: number;
  uuid: string;
  email: string | null;
  role: UserRole;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  locale: Locale;
  isActive: boolean;
  hotelId?: number;
  permissions: StaffPermission[];
  createdAt: string;
}

export interface AdminUsersResponse {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  users: AdminUserItem[];
}

export interface CreateManagerPayload {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  hotelId: number;
}

export interface UpdateManagerPayload {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  locale?: Locale;
  hotelId?: number;
}

export interface AdminHotelBalance {
  hotelId: number;
  hotelName: string;
  city: string;
  pendingBalance: number;
  paidTotal: number;
  waivedTotal: number;
  pendingCount: number;
  paidCount: number;
  waivedCount: number;
}

export interface AdminCommissionRecord {
  id: number;
  reservationId: number;
  hotelId: number;
  feeAmount: string | number;
  currency: string;
  status: FeeSettlementStatus;
  settlementRef: string | null;
  settledAt: string | null;
  notes: string | null;
  createdAt: string;
  hotel?: { id: number; name: string; city: string };
  reservation?: {
    id: number;
    bookingRef: string;
    bookingType: BookingType;
    status: ReservationStatus;
    totalAmount: string | number;
    platformFeeAmount: string | number;
  };
}

export interface AdminCommissionsResponse {
  platformSummary: {
    pendingBalance: number;
    paidTotal: number;
    waivedTotal: number;
    totalCommission: number;
    currency: string;
  };
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  records: AdminCommissionRecord[];
}

export interface AdminSettlementRecord {
  id: number;
  hotelId: number;
  reservationId: number;
  feeAmount: string | number;
  currency: string;
  status: FeeSettlementStatus;
  settlementRef: string | null;
  settledAt: string | null;
  notes: string | null;
  createdAt: string;
  hotel?: { id: number; name: string };
  reservation?: { id: number; bookingRef: string };
}

export interface AdminSettlementsResponse {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  settlements: AdminSettlementRecord[];
}

export interface SettleHotelCommissionsPayload {
  amount: number;
  settlementRef: string;
  feeRecordIds?: number[];
  settledAt?: string;
  notes?: string;
}

export interface SettleHotelCommissionsResult {
  hotelId: number;
  settledCount: number;
  settledRecordIds: number[];
  settledAmount: number;
  remainingPendingBalance: number;
  currency: string;
  settlementRef: string;
  settledAt: string;
}

export interface AdminReservationReportResponse {
  summary: {
    totalReservations: number;
    totalAccommodationSubtotal: number;
    totalPlatformFee: number;
    totalAmount: number;
    currency: string;
  };
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  reservations: Array<{
    id: number;
    hotelId: number;
    bookingRef: string;
    bookingType: BookingType;
    status: ReservationStatus;
    checkInDate: string;
    checkOutDate: string;
    nights: number;
    accommodationSubtotal: string | number;
    platformFeeAmount: string | number;
    totalAmount: string | number;
    currency: string;
    createdAt: string;
    hotel?: { id: number; name: string };
    guests?: Array<{ firstName: string; lastName: string }>;
  }>;
}

export interface AdminPaymentReportItem {
  id: number;
  uuid: string;
  amount: string | number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  referenceNumber: string | null;
  paidAt: string | null;
  verifiedAt: string | null;
  createdAt: string;
  reservation?: {
    id: number;
    hotelId: number;
    bookingRef: string;
    bookingType: BookingType;
    status: ReservationStatus;
  };
}

export interface AdminPaymentReportResponse {
  summary: {
    totalPayments: number;
    totalAmount: number;
    currency: string;
  };
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  payments: AdminPaymentReportItem[];
}

export interface AdminAuditLogItem {
  id: number;
  userId: number | null;
  action: string;
  entityType: string;
  entityId: number | null;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress: string | null;
  userAgent?: string | null;
  createdAt: string;
  user?: {
    id: number;
    email: string | null;
    role: UserRole;
    firstName: string | null;
    lastName: string | null;
  } | null;
}

export interface AdminAuditLogsResponse {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  logs: AdminAuditLogItem[];
}
