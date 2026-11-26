import type { Locale } from './auth';

export type RoomType = 'SINGLE' | 'DOUBLE' | 'TWIN' | 'TRIPLE' | 'SUITE' | 'DORMITORY';
export type BedType = 'SINGLE' | 'DOUBLE' | 'BUNK_TOP' | 'BUNK_BOTTOM' | 'SOFA_BED';

export interface RoomTranslation {
  id: number;
  roomId: number;
  locale: Locale;
  name: string;
  description: string | null;
}

export interface RoomImage {
  id: number;
  roomId: number;
  storageKey: string;
  url: string;
  altText: string | null;
  sortOrder: number;
  isCover: boolean;
}

export interface Bed {
  id: number;
  roomId: number;
  label: string;
  bedType: BedType;
  pricePerNight: string | number;
  isActive: boolean;
}

export interface MaintenanceBlock {
  id: number;
  hotelId: number;
  roomId: number;
  startDate: string;
  endDate: string;
  reason: string | null;
}

export interface Room {
  id: number;
  uuid: string;
  hotelId: number;
  roomNumber: string | null;
  roomType: RoomType;
  floor: number | null;
  maxOccupancy: number;
  basePricePerNight: string | number;
  allowBedBooking: boolean;
  isActive: boolean;
  amenitiesJson: string | null;
  translations?: RoomTranslation[];
  images?: RoomImage[];
  beds?: Bed[];
  maintenanceBlocks?: MaintenanceBlock[];
}
