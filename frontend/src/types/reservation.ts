import type { RoomType, BedType } from './inventory';
import type { HotelPaymentProvider } from './hotel';
import type { PaymentMethod, PaymentStatus } from './payment';

export interface PublicHotelPaymentAccount {
  id: number;
  provider: HotelPaymentProvider;
  accountName: string;
  accountNumber: string;
  bankName: string | null;
}

export type AllocationMode = 'ENTIRE_ROOM' | 'BED';
export type BookingType = 'ONLINE' | 'WALK_IN' | 'PHONE';
export type IdDocumentType = 'PASSPORT' | 'NATIONAL_ID' | 'DRIVING_LICENCE';

export type ReservationStatus =
  | 'PENDING_PAYMENT'
  | 'PENDING_VERIFICATION'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'CHECKED_IN'
  | 'CHECKED_OUT'
  | 'NO_SHOW';

export interface AllocationInput {
  roomId: number;
  allocationMode: AllocationMode;
  bedId?: number;
}

export interface GuestInput {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  idType?: IdDocumentType;
  idNumber?: string;
  isPrimary?: boolean;
}

export interface CreateOnlineReservationRequest {
  hotelId: number;
  checkInDate: string;
  checkOutDate: string;
  adultCount?: number;
  childCount?: number;
  specialRequests?: string;
  primaryGuest: GuestInput;
  additionalGuests?: GuestInput[];
  allocations: AllocationInput[];
}

export interface ReservationPaymentSummary {
  id: number;
  uuid?: string;
  amount: string | number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  referenceNumber: string | null;
  paidAt?: string | null;
  createdAt: string;
}

export interface Reservation {
  id: number;
  uuid: string;
  hotelId: number;
  userId: number | null;
  bookingRef: string;
  bookingType: BookingType;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  adultCount: number;
  childCount: number;
  status: ReservationStatus;
  accommodationSubtotal: string | number;
  platformFeeAmount: string | number;
  totalAmount: string | number;
  currency: string;
  specialRequests: string | null;
  expiresAt: string | null;
  createdAt: string;
  hotel?: {
    id: number;
    name: string;
    city: string;
    contactPhone: string | null;
    contactEmail: string | null;
    paymentAccounts?: PublicHotelPaymentAccount[];
  };
  guests?: Array<{
    id: number;
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
    isPrimary: boolean;
  }>;
  allocations?: Array<{
    id: number;
    allocationMode: AllocationMode;
    roomId: number;
    bedId: number | null;
    room?: { id: number; roomNumber: string | null; roomType: RoomType };
    bed?: { id: number; label: string; bedType: BedType } | null;
  }>;
  payments?: ReservationPaymentSummary[];
  refundPolicyNote?: string | null;
}

export interface AvailabilityHotelResult {
  hotelId: number;
  name: string;
  slug: string;
  city: string;
  starRating: number | null;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: Array<{
    roomId: number;
    roomNumber: string | null;
    roomType: RoomType;
    floor: number | null;
    maxOccupancy: number;
    basePricePerNight: number;
    allowBedBooking: boolean;
    amenities: string[];
    entireRoomAvailable: boolean;
    entireRoomStayPrice: number | null;
    availableBeds: Array<{
      bedId: number;
      label: string;
      bedType: BedType;
      pricePerNight: number;
      stayPrice: number;
    }>;
  }>;
}
