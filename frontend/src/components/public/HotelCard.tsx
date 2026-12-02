'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useLocale } from '@/i18n/LocaleContext';
import {
  formatCurrency,
  getHotelCoverImage,
  getHotelTranslation,
  getLocalizedHotelName,
} from '@/lib/hotel-utils';
import type { Hotel } from '@/types/hotel';
import type { AvailabilityHotelResult } from '@/types/reservation';

export interface HotelCardProps {
  hotel: Hotel;
  availability?: AvailabilityHotelResult;
  checkIn?: string;
  checkOut?: string;
}

export function HotelCard({ hotel, availability, checkIn, checkOut }: HotelCardProps) {
  const { locale, t } = useLocale();
  const [imgError, setImgError] = useState(false);

  const translation = getHotelTranslation(hotel, locale);
  const name = getLocalizedHotelName(hotel, locale);
  const coverUrl = getHotelCoverImage(hotel);

  const lowestNightlyRate = availability
    ? availability.rooms.reduce<number | null>((min, room) => {
      const roomCandidates: number[] = [];
      if (room.entireRoomAvailable) {
        roomCandidates.push(room.basePricePerNight);
      }
      for (const bed of room.availableBeds) {
        roomCandidates.push(bed.pricePerNight);
      }
      if (roomCandidates.length === 0) return min;
      const roomMin = Math.min(...roomCandidates);
      return min === null ? roomMin : Math.min(min, roomMin);
    }, null)
    : null;

  const query = new URLSearchParams();
  if (checkIn) query.set('checkIn', checkIn);
  if (checkOut) query.set('checkOut', checkOut);
  const href = query.toString() ? `/hotels/${hotel.id}?${query.toString()}` : `/hotels/${hotel.id}`;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-warm-cream shadow-sm transition-all duration-300 ease-out hover:-translate-y-1 hover:border-emerald-300 hover:shadow-lg motion-reduce:transition-none motion-reduce:transform-none">
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-100">
        {coverUrl && !imgError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl}
            alt={name}
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:transform-none"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-warm-cream text-xs font-medium text-zinc-500">
            {t('hotels.noImages')}
          </div>
        )}
        {hotel.starRating !== null && hotel.starRating > 0 && (
          <span className="absolute top-3 right-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-zinc-900 shadow-sm">
            {hotel.starRating} <span className="text-coffee-red" aria-hidden="true">⭐</span>
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-zinc-900">{name}</h3>
            <p className="mt-0.5 text-xs font-medium text-emerald-800">
              {hotel.city}
              {hotel.subCity ? `, ${hotel.subCity}` : ''}
            </p>
          </div>
        </div>

        {translation?.description && (
          <p className="mt-2.5 line-clamp-2 text-sm text-zinc-600">{translation.description}</p>
        )}

        <div className="mt-auto pt-4">
          {availability && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-forest-green/10 px-3 py-2 text-xs">
              <span className="font-semibold text-emerald-900">
                {availability.rooms.length} {t('hotels.availableRoomsCount')}
              </span>
              {lowestNightlyRate !== null && (
                <span className="font-bold text-emerald-800">
                  {t('hotels.fromPrice')} {formatCurrency(lowestNightlyRate)} {t('hotels.perNight')}
                </span>
              )}
            </div>
          )}

          <Link
            href={href}
            className="inline-flex w-full items-center justify-center rounded-lg bg-coffee-red px-4 py-2 text-sm font-medium text-white transition-all duration-200 ease-out hover:bg-coffee-red/90 hover:shadow-sm active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-coffee-red focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:transform-none"
          >
            {t('actions.viewDetails')}
          </Link>
        </div>
      </div>
    </article>
  );
}
