import type { Locale } from './auth';

export type HotelPaymentProvider = 'TELEBIRR' | 'CBE_BIRR' | 'BANK_TRANSFER' | 'CASH';

export interface HotelTranslation {
  id: number;
  hotelId: number;
  locale: Locale;
  name: string;
  description: string | null;
  addressText: string | null;
  amenities: string | null;
}

export interface HotelImage {
  id: number;
  hotelId: number;
  storageKey: string;
  url: string;
  altText: string | null;
  sortOrder: number;
  isCover: boolean;
  createdAt: string;
}

export interface HotelPaymentAccount {
  id: number;
  hotelId: number;
  provider: HotelPaymentProvider;
  accountName: string;
  accountNumber: string;
  bankName: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Hotel {
  id: number;
  uuid: string;
  name: string;
  slug: string;
  city: string;
  subCity: string | null;
  woreda: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  starRating: number | null;
  contactPhone: string | null;
  contactEmail: string | null;
  isActive: boolean;
  isApproved: boolean;
  createdAt: string;
  updatedAt: string;
  translations?: HotelTranslation[];
  images?: HotelImage[];
  paymentAccounts?: HotelPaymentAccount[];
}
