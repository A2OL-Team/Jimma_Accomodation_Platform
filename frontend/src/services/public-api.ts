import { apiClient } from '@/lib/api-client';
import type { Locale } from '@/types/auth';
import type { Hotel } from '@/types/hotel';
import type { RoomType } from '@/types/inventory';
import type { PaymentMethod, SubmitPaymentProofResponse } from '@/types/payment';
import type {
  AllocationMode,
  AvailabilityHotelResult,
  CreateOnlineReservationRequest,
  Reservation,
  ReservationStatus,
} from '@/types/reservation';

export interface AvailabilitySearchParams {
  checkIn: string;
  checkOut: string;
  hotelId?: number;
  city?: string;
  adultCount?: number;
  childCount?: number;
  roomType?: RoomType;
  allocationMode?: AllocationMode;
  minPrice?: number;
  maxPrice?: number;
}

export interface GuestReservationsListResponse {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  reservations: Reservation[];
}

export interface SubmitPaymentProofInput {
  bookingRef: string;
  contact: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string;
  paymentAccountId?: number;
  paidAt?: string;
  receipt?: File | null;
}

export const publicApi = {
  listHotels(): Promise<Hotel[]> {
    return apiClient.get<Hotel[]>('/hotels');
  },

  getHotel(hotelId: number): Promise<Hotel> {
    return apiClient.get<Hotel>(`/hotels/${hotelId}`);
  },

  getHotelTranslations(hotelId: number, locale?: Locale) {
    return apiClient.get(`/hotels/${hotelId}/translations`, {
      params: locale ? { locale } : undefined,
    });
  },

  searchAvailability(params: AvailabilitySearchParams): Promise<AvailabilityHotelResult[]> {
    return apiClient.get<AvailabilityHotelResult[]>('/availability', {
      params: {
        checkIn: params.checkIn,
        checkOut: params.checkOut,
        hotelId: params.hotelId,
        city: params.city,
        adultCount: params.adultCount,
        childCount: params.childCount,
        roomType: params.roomType,
        allocationMode: params.allocationMode,
        minPrice: params.minPrice,
        maxPrice: params.maxPrice,
      },
    });
  },

  createOnlineReservation(payload: CreateOnlineReservationRequest): Promise<Reservation> {
    return apiClient.post<Reservation>('/reservations', payload);
  },

  lookupReservation(bookingRef: string, contact: string): Promise<Reservation> {
    return apiClient.get<Reservation>('/reservations/lookup', {
      params: { bookingRef, contact },
    });
  },

  listMyReservations(params?: {
    status?: ReservationStatus;
    page?: number;
    limit?: number;
  }): Promise<GuestReservationsListResponse> {
    return apiClient.get<GuestReservationsListResponse>('/reservations/my', {
      params: {
        status: params?.status,
        page: params?.page,
        limit: params?.limit,
      },
    });
  },

  getMyReservationById(id: number): Promise<Reservation> {
    return apiClient.get<Reservation>(`/reservations/my/${id}`);
  },

  cancelReservation(
    bookingRef: string,
    payload: { contact?: string; cancellationReason: string }
  ): Promise<Reservation> {
    return apiClient.post<Reservation>(`/reservations/${encodeURIComponent(bookingRef)}/cancel`, payload);
  },

  submitPaymentProof(input: SubmitPaymentProofInput): Promise<SubmitPaymentProofResponse> {
    const formData = new FormData();
    formData.append('bookingRef', input.bookingRef.trim());
    formData.append('contact', input.contact.trim());
    formData.append('paymentMethod', input.paymentMethod);
    formData.append('referenceNumber', input.referenceNumber.trim());
    if (input.paymentAccountId) {
      formData.append('paymentAccountId', String(input.paymentAccountId));
    }
    if (input.paidAt) {
      formData.append('paidAt', input.paidAt);
    }
    if (input.receipt) {
      formData.append('receipt', input.receipt);
    }

    return apiClient.post<SubmitPaymentProofResponse>('/reservations/payment-proof', formData);
  },
};
