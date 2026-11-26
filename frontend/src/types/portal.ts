import type { Locale, StaffPermission } from './auth';
import type { BedType, RoomType } from './inventory';
import type { FeeSettlementStatus, PaymentMethod, PaymentStatus } from './payment';
import type { BookingType, Reservation, ReservationStatus } from './reservation';

export interface HotelDashboardData {
  dateRange: { startDate: string; endDate: string };
  inventory: {
    totalRooms: number;
    activeRooms: number;
    inactiveRooms: number;
    maintenanceRooms: number;
    availableRooms: number;
    reservedRooms: number;
    totalBeds: number;
    availableBeds: number;
    reservedBeds: number;
    occupancyRate: number;
    bedOccupancyRate: number;
  };
  reservations: {
    total: number;
    confirmed: number;
    byStatus: Record<string, number>;
    byBookingType: Record<string, number>;
  };
  payments: {
    pendingVerifications: number;
  };
  commissions: {
    pendingBalance: number;
    paidTotal: number;
    waivedTotal: number;
    currency: string;
  };
  recentReservations: Array<{
    id: number;
    bookingRef: string;
    bookingType: BookingType;
    status: ReservationStatus;
    checkInDate: string;
    checkOutDate: string;
    totalAmount: string | number;
    createdAt: string;
    guests: Array<{ firstName: string; lastName: string }>;
  }>;
}

export interface HotelPaymentItem {
  id: number;
  uuid: string;
  reservationId: number;
  amount: string | number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  referenceNumber: string | null;
  hasReceipt: boolean;
  paidAt: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  reservation?: {
    id: number;
    bookingRef: string;
    status: ReservationStatus;
    checkInDate: string;
    checkOutDate: string;
    totalAmount: string | number;
    guests?: Array<{ firstName: string; lastName: string; email: string | null; phone: string | null }>;
  };
  paymentAccount?: {
    id: number;
    provider: string;
    accountName: string;
    accountNumber: string;
    bankName: string | null;
  } | null;
}

export interface StaffMember {
  id: number;
  uuid: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  locale: Locale;
  role: 'HOTEL_STAFF';
  hotelId: number;
  isActive: boolean;
  permissions: StaffPermission[];
  createdAt: string;
}

export interface HotelCommissionItem {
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
  reservation?: {
    id: number;
    bookingRef: string;
    bookingType: BookingType;
    checkInDate: string;
    checkOutDate: string;
    totalAmount: string | number;
    platformFeeAmount: string | number;
    status: ReservationStatus;
  };
}

export interface HotelCommissionsResponse {
  summary: {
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
  records: HotelCommissionItem[];
}

export interface AuditLogItem {
  id: number;
  userId: number | null;
  action: string;
  entityType: string;
  entityId: number | null;
  ipAddress: string | null;
  createdAt: string;
  user?: {
    id: number;
    email: string;
    firstName: string | null;
    lastName: string | null;
    role: string;
  } | null;
}

export interface PaginatedResult<T> {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  items: T[];
}

export interface HotelReservationsResponse {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  reservations: Reservation[];
}

export interface CreateRoomPayload {
  roomNumber?: string;
  roomType: RoomType;
  floor?: number;
  maxOccupancy: number;
  basePricePerNight: number;
  allowBedBooking: boolean;
  amenities?: string[];
}

export interface CreateBedPayload {
  label: string;
  bedType: BedType;
  pricePerNight: number;
}
