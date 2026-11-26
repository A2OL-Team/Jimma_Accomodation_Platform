'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useLocale } from '@/i18n/LocaleContext';
import { publicApi } from '@/services/public-api';
import {
  formatCurrency,
  getBedTypeTranslationKey,
  getHotelTranslation,
  getLocalizedHotelName,
  getRoomTypeTranslationKey,
  getTodayIsoDate,
  getTomorrowIsoDate,
  parseAmenities,
} from '@/lib/hotel-utils';
import type { Hotel } from '@/types/hotel';
import type { AllocationInput, AllocationMode, AvailabilityHotelResult } from '@/types/reservation';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';

interface SelectedAllocation extends AllocationInput {
  label: string;
  stayPrice: number;
}

function HotelDetailsContent() {
  const params = useParams<{ hotelId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { locale, t } = useLocale();

  const hotelId = Number(params.hotelId);

  const [checkIn, setCheckIn] = useState(() => searchParams.get('checkIn') || getTodayIsoDate());
  const [checkOut, setCheckOut] = useState(
    () => searchParams.get('checkOut') || getTomorrowIsoDate(searchParams.get('checkIn') || undefined)
  );
  const [adultCount, setAdultCount] = useState(() => searchParams.get('adultCount') || '1');
  const [allocationModeFilter, setAllocationModeFilter] = useState(
    () => searchParams.get('allocationMode') || ''
  );

  const [hotel, setHotel] = useState<Hotel | null>(null);
  const [availability, setAvailability] = useState<AvailabilityHotelResult | null>(null);
  const [loadingHotel, setLoadingHotel] = useState(true);
  const [loadingAvail, setLoadingAvail] = useState(true);
  const [hotelError, setHotelError] = useState<string | null>(null);
  const [availError, setAvailError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);

  const [selected, setSelected] = useState<SelectedAllocation[]>([]);

  const loadHotel = useCallback(async () => {
    if (!Number.isFinite(hotelId) || hotelId <= 0) {
      setHotelError(t('hotels.hotelNotFound'));
      setLoadingHotel(false);
      return;
    }
    setLoadingHotel(true);
    setHotelError(null);
    try {
      const data = await publicApi.getHotel(hotelId);
      setHotel(data);
    } catch (err) {
      setHotelError(err instanceof Error ? err.message : t('hotels.hotelNotFound'));
    } finally {
      setLoadingHotel(false);
    }
  }, [hotelId, t]);

  const loadAvailability = useCallback(async () => {
    if (!Number.isFinite(hotelId) || hotelId <= 0) return;

    if (!checkIn || !checkOut) {
      setDateError(t('hotels.dateErrorMissing'));
      return;
    }
    if (new Date(checkIn) >= new Date(checkOut)) {
      setDateError(t('hotels.dateErrorOrder'));
      return;
    }

    setDateError(null);
    setAvailError(null);
    setLoadingAvail(true);
    setSelected([]);

    try {
      const results = await publicApi.searchAvailability({
        hotelId,
        checkIn,
        checkOut,
        adultCount: Number(adultCount) || 1,
        allocationMode: (allocationModeFilter || undefined) as AllocationMode | undefined,
      });
      setAvailability(results[0] || null);
    } catch (err) {
      setAvailError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoadingAvail(false);
    }
  }, [adultCount, allocationModeFilter, checkIn, checkOut, hotelId, t]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadHotel();
      void loadAvailability();
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotelId]);

  const isSelectedEntireRoom = (roomId: number) =>
    selected.some((item) => item.roomId === roomId && item.allocationMode === 'ENTIRE_ROOM');

  const isSelectedBed = (bedId: number) =>
    selected.some((item) => item.bedId === bedId && item.allocationMode === 'BED');

  const toggleEntireRoom = (roomId: number, label: string, stayPrice: number) => {
    setSelected((prev) => {
      const exists = prev.some((s) => s.roomId === roomId && s.allocationMode === 'ENTIRE_ROOM');
      if (exists) {
        return prev.filter((s) => !(s.roomId === roomId && s.allocationMode === 'ENTIRE_ROOM'));
      }
      // Remove any individual bed selections in this same room
      const withoutRoomBeds = prev.filter((s) => s.roomId !== roomId);
      return [
        ...withoutRoomBeds,
        { roomId, allocationMode: 'ENTIRE_ROOM', label, stayPrice },
      ];
    });
  };

  const toggleBed = (roomId: number, bedId: number, label: string, stayPrice: number) => {
    setSelected((prev) => {
      const exists = prev.some((s) => s.bedId === bedId && s.allocationMode === 'BED');
      if (exists) {
        return prev.filter((s) => !(s.bedId === bedId && s.allocationMode === 'BED'));
      }
      // Remove entire room selection for this room if present
      const withoutEntireRoom = prev.filter(
        (s) => !(s.roomId === roomId && s.allocationMode === 'ENTIRE_ROOM')
      );
      return [
        ...withoutEntireRoom,
        { roomId, allocationMode: 'BED', bedId, label, stayPrice },
      ];
    });
  };

  const totalSelectedPrice = useMemo(
    () => selected.reduce((sum, item) => sum + item.stayPrice, 0),
    [selected]
  );

  const handleProceedToBook = () => {
    if (selected.length === 0) return;
    const allocationsParam = encodeURIComponent(
      JSON.stringify(
        selected.map(({ roomId, allocationMode, bedId }) => ({
          roomId,
          allocationMode,
          ...(bedId ? { bedId } : {}),
        }))
      )
    );
    const qs = new URLSearchParams({
      checkIn,
      checkOut,
      adultCount,
      allocations: allocationsParam,
    });
    router.push(`/book/${hotelId}?${qs.toString()}`);
  };

  if (loadingHotel) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingSpinner label={t('states.loading')} />
      </div>
    );
  }

  if (hotelError || !hotel) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <ErrorState
          title={t('states.errorTitle')}
          message={hotelError || t('hotels.hotelNotFound')}
          retryLabel={t('actions.retry')}
          onRetry={() => void loadHotel()}
        />
        <div className="mt-4">
          <Link href="/hotels" className="text-sm font-medium text-emerald-700 hover:underline">
            ← {t('actions.back')}
          </Link>
        </div>
      </div>
    );
  }

  const translation = getHotelTranslation(hotel, locale);
  const hotelName = getLocalizedHotelName(hotel, locale);
  const amenities = parseAmenities(translation?.amenities);
  const images = hotel.images || [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <Link href="/hotels" className="text-sm font-medium text-emerald-700 hover:underline">
          ← {t('nav.hotels')}
        </Link>
      </div>

      {/* Hotel Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-200 pb-6 md:flex-row md:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-4xl">
              {hotelName}
            </h1>
            {hotel.starRating !== null && hotel.starRating > 0 && (
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 border border-amber-200">
                {hotel.starRating} {t('hotels.stars')}
              </span>
            )}
          </div>
          <p className="mt-2 text-sm text-zinc-600">
            <span className="font-medium text-zinc-800">{t('hotels.locationLabel')}:</span>{' '}
            {hotel.city}
            {hotel.subCity ? `, ${hotel.subCity}` : ''}
            {hotel.woreda ? `, ${hotel.woreda}` : ''}
            {translation?.addressText ? ` — ${translation.addressText}` : ''}
          </p>
        </div>

        {(hotel.contactPhone || hotel.contactEmail) && (
          <div className="text-sm text-zinc-600">
            <span className="font-medium text-zinc-800">{t('hotels.contactLabel')}:</span>{' '}
            {hotel.contactPhone || ''}
            {hotel.contactPhone && hotel.contactEmail ? ' • ' : ''}
            {hotel.contactEmail || ''}
          </div>
        )}
      </div>

      {/* Photo Gallery */}
      <div className="mt-6">
        {images.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {images.map((img) => (
              <div
                key={img.id}
                className="aspect-[16/10] overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.url}
                  alt={img.altText || hotelName}
                  className="h-full w-full object-cover"
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-zinc-100 text-sm text-zinc-500">
            {t('hotels.noImages')}
          </div>
        )}
      </div>

      {/* Description & Amenities */}
      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-2">
          <h2 className="text-lg font-semibold text-zinc-900">{t('hotels.descriptionTitle')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-zinc-700">
            {translation?.description || t('states.empty')}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-zinc-900">{t('hotels.amenitiesTitle')}</h2>
          {amenities.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-2">
              {amenities.map((amenity) => (
                <li
                  key={amenity}
                  className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700"
                >
                  {amenity}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-zinc-500">{t('states.empty')}</p>
          )}
        </div>
      </div>

      {/* Live Availability Search */}
      <section className="mt-10">
        <h2 className="text-xl font-bold text-zinc-900 sm:text-2xl">
          {t('hotels.availabilityTitle')}
        </h2>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadAvailability();
          }}
          className="mt-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              type="date"
              name="checkIn"
              label={t('hotels.filterCheckIn')}
              value={checkIn}
              min={getTodayIsoDate()}
              onChange={(e) => setCheckIn(e.target.value)}
              required
            />
            <Input
              type="date"
              name="checkOut"
              label={t('hotels.filterCheckOut')}
              value={checkOut}
              min={checkIn || getTodayIsoDate()}
              onChange={(e) => setCheckOut(e.target.value)}
              required
            />
            <Input
              type="number"
              name="adultCount"
              label={t('hotels.filterAdults')}
              min={1}
              max={20}
              value={adultCount}
              onChange={(e) => setAdultCount(e.target.value)}
            />
            <Select
              name="allocationMode"
              label={t('hotels.filterMode')}
              value={allocationModeFilter}
              onChange={(e) => setAllocationModeFilter(e.target.value)}
              options={[
                { value: '', label: t('hotels.filterAllModes') },
                { value: 'ENTIRE_ROOM', label: t('hotels.entireRoomOption') },
                { value: 'BED', label: t('hotels.bedOption') },
              ]}
            />
            <div className="flex items-end">
              <Button type="submit" className="w-full" isLoading={loadingAvail}>
                {t('hotels.searchAvailability')}
              </Button>
            </div>
          </div>

          {dateError && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-600">
              {dateError}
            </p>
          )}
        </form>

        <div className="mt-6">
          {loadingAvail ? (
            <LoadingSpinner label={t('states.loading')} />
          ) : availError ? (
            <ErrorState
              title={t('states.errorTitle')}
              message={availError}
              retryLabel={t('actions.retry')}
              onRetry={() => void loadAvailability()}
            />
          ) : !availability || availability.rooms.length === 0 ? (
            <EmptyState title={t('states.empty')} description={t('hotels.noAvailability')} />
          ) : (
            <div className="space-y-4">
              {availability.rooms.map((room) => {
                const roomLabel = `${t(getRoomTypeTranslationKey(room.roomType))}${
                  room.roomNumber ? ` #${room.roomNumber}` : ''
                }`;
                const roomSelected = isSelectedEntireRoom(room.roomId);

                return (
                  <div
                    key={room.roomId}
                    className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-col justify-between gap-4 border-b border-zinc-100 pb-4 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-semibold text-zinc-900">{roomLabel}</h3>
                          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700">
                            {room.allowBedBooking
                              ? t('hotels.bedBookingAllowed')
                              : t('hotels.roomOnlyNotice')}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-600">
                          {t('hotels.maxOccupancy')}: {room.maxOccupancy}
                          {room.floor !== null ? ` • ${t('hotels.floorLabel')}: ${room.floor}` : ''}
                        </p>
                        {room.amenities.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {room.amenities.map((a) => (
                              <span
                                key={a}
                                className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600"
                              >
                                {a}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {room.entireRoomAvailable && room.entireRoomStayPrice !== null && (
                        <div className="flex flex-col items-start gap-2 sm:items-end">
                          <div className="text-right">
                            <p className="text-base font-bold text-emerald-800">
                              {formatCurrency(room.entireRoomStayPrice)}{' '}
                              <span className="text-xs font-normal text-zinc-500">
                                ({t('hotels.forNights')} {availability.nights}{' '}
                                {availability.nights === 1
                                  ? t('hotels.nightLabel')
                                  : t('hotels.nightsLabel')}
                                )
                              </span>
                            </p>
                            <p className="text-xs text-zinc-500">
                              {formatCurrency(room.basePricePerNight)} {t('hotels.perNight')}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant={roomSelected ? 'secondary' : 'primary'}
                            size="sm"
                            onClick={() =>
                              toggleEntireRoom(
                                room.roomId,
                                `${roomLabel} (${t('hotels.entireRoomOption')})`,
                                room.entireRoomStayPrice!
                              )
                            }
                          >
                            {roomSelected ? t('actions.cancel') : t('hotels.entireRoomOption')}
                          </Button>
                        </div>
                      )}
                    </div>

                    {room.allowBedBooking && room.availableBeds.length > 0 && (
                      <div className="mt-4">
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                          {t('hotels.bedOption')}
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {room.availableBeds.map((bed) => {
                            const bedSelected = isSelectedBed(bed.bedId);
                            const bedLabel = `${roomLabel} — ${bed.label} (${t(
                              getBedTypeTranslationKey(bed.bedType)
                            )})`;
                            return (
                              <div
                                key={bed.bedId}
                                className={`flex items-center justify-between rounded-xl border p-3 transition-colors ${
                                  bedSelected
                                    ? 'border-emerald-600 bg-emerald-50'
                                    : 'border-zinc-200 bg-zinc-50'
                                }`}
                              >
                                <div>
                                  <p className="text-sm font-semibold text-zinc-900">{bed.label}</p>
                                  <p className="text-xs text-zinc-600">
                                    {t(getBedTypeTranslationKey(bed.bedType))}
                                  </p>
                                  <p className="mt-1 text-xs font-bold text-emerald-800">
                                    {formatCurrency(bed.stayPrice)} ({formatCurrency(bed.pricePerNight)}{' '}
                                    {t('hotels.perNight')})
                                  </p>
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={bedSelected ? 'secondary' : 'primary'}
                                  onClick={() =>
                                    toggleBed(room.roomId, bed.bedId, bedLabel, bed.stayPrice)
                                  }
                                >
                                  {bedSelected ? t('actions.cancel') : t('actions.confirm')}
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Selection Summary */}
        <div className="mt-8 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-semibold text-emerald-950">
                {t('hotels.selectedItems')} ({selected.length})
              </h3>
              {selected.length === 0 ? (
                <p className="mt-1 text-sm text-emerald-800">{t('hotels.selectPrompt')}</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm text-emerald-900">
                  {selected.map((item) => (
                    <li key={`${item.roomId}-${item.allocationMode}-${item.bedId || 'room'}`}>
                      • {item.label} — <span className="font-semibold">{formatCurrency(item.stayPrice)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-col items-start gap-2 sm:items-end">
              {selected.length > 0 && (
                <p className="text-lg font-bold text-emerald-950">
                  {formatCurrency(totalSelectedPrice)}
                </p>
              )}
              <Button
                type="button"
                size="lg"
                disabled={selected.length === 0}
                onClick={handleProceedToBook}
              >
                {t('hotels.proceedToBook')}
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function HotelDetailsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900">
      <PublicHeader />
      <main className="flex-1">
        <Suspense fallback={<LoadingSpinner />}>
          <HotelDetailsContent />
        </Suspense>
      </main>
      <PublicFooter />
    </div>
  );
}
