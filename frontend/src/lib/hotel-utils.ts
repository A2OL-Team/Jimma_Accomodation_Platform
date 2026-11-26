import type { TranslationKey } from '@/i18n/LocaleContext';
import type { Locale } from '@/types/auth';
import type { Hotel, HotelTranslation } from '@/types/hotel';
import type { BedType, RoomType } from '@/types/inventory';

export function getHotelTranslation(hotel: Hotel, locale: Locale): HotelTranslation | undefined {
  if (!hotel.translations || hotel.translations.length === 0) return undefined;
  return (
    hotel.translations.find((tr) => tr.locale === locale) ||
    hotel.translations.find((tr) => tr.locale === 'en') ||
    hotel.translations[0]
  );
}

export function getLocalizedHotelName(hotel: Hotel, locale: Locale): string {
  return getHotelTranslation(hotel, locale)?.name || hotel.name;
}

export function parseAmenities(amenitiesStr?: string | null): string[] {
  if (!amenitiesStr) return [];
  try {
    const parsed = JSON.parse(amenitiesStr);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
    }
  } catch {
    // Fallback for comma-separated amenities
  }
  return amenitiesStr
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getHotelCoverImage(hotel: Hotel): string | null {
  if (!hotel.images || hotel.images.length === 0) return null;
  const cover = hotel.images.find((img) => img.isCover) || hotel.images[0];
  return cover?.url || null;
}

export function formatCurrency(amount: string | number, currency = 'ETB'): string {
  const num = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(num)) return `${amount} ${currency}`;
  return `${num.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`;
}

export function formatDateRange(checkIn: string, checkOut: string): string {
  const start = checkIn.slice(0, 10);
  const end = checkOut.slice(0, 10);
  return `${start} -> ${end}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTomorrowIsoDate(fromDate?: string): string {
  const base = fromDate ? new Date(`${fromDate}T00:00:00`) : new Date();
  base.setDate(base.getDate() + 1);
  const year = base.getFullYear();
  const month = String(base.getMonth() + 1).padStart(2, '0');
  const day = String(base.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getRoomTypeTranslationKey(roomType: RoomType): TranslationKey {
  const map: Record<RoomType, TranslationKey> = {
    SINGLE: 'status.ROOM_SINGLE',
    DOUBLE: 'status.ROOM_DOUBLE',
    TWIN: 'status.ROOM_TWIN',
    TRIPLE: 'status.ROOM_TRIPLE',
    SUITE: 'status.ROOM_SUITE',
    DORMITORY: 'status.ROOM_DORMITORY',
  };
  return map[roomType];
}

export function getBedTypeTranslationKey(bedType: BedType): TranslationKey {
  const map: Record<BedType, TranslationKey> = {
    SINGLE: 'status.BED_SINGLE',
    DOUBLE: 'status.BED_DOUBLE',
    BUNK_TOP: 'status.BED_BUNK_TOP',
    BUNK_BOTTOM: 'status.BED_BUNK_BOTTOM',
    SOFA_BED: 'status.BED_SOFA_BED',
  };
  return map[bedType];
}
