'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale } from '@/i18n/LocaleContext';
import { publicApi } from '@/services/public-api';
import { getLocalizedHotelName, getTodayIsoDate } from '@/lib/hotel-utils';
import type { Hotel } from '@/types/hotel';
import type { RoomType } from '@/types/inventory';
import type { AllocationMode, AvailabilityHotelResult } from '@/types/reservation';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { HotelCard } from '@/components/public/HotelCard';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';

function HotelsPageContent() {
  const searchParams = useSearchParams();
  const { locale, t } = useLocale();

  const [searchQuery, setSearchQuery] = useState('');
  const [city, setCity] = useState(searchParams.get('city') || '');
  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') || '');
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') || '');
  const [roomType, setRoomType] = useState(searchParams.get('roomType') || '');
  const [allocationMode, setAllocationMode] = useState(searchParams.get('allocationMode') || '');
  const [adultCount, setAdultCount] = useState(searchParams.get('adultCount') || '1');

  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [availabilityMap, setAvailabilityMap] = useState<Map<number, AvailabilityHotelResult> | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);

  const runSearch = useCallback(
    async (opts?: {
      nextCheckIn?: string;
      nextCheckOut?: string;
      nextCity?: string;
      nextRoomType?: string;
      nextMode?: string;
      nextAdults?: string;
    }) => {
      const targetCheckIn = opts?.nextCheckIn ?? checkIn;
      const targetCheckOut = opts?.nextCheckOut ?? checkOut;
      const targetCity = opts?.nextCity ?? city;
      const targetRoomType = opts?.nextRoomType ?? roomType;
      const targetMode = opts?.nextMode ?? allocationMode;
      const targetAdults = opts?.nextAdults ?? adultCount;

      setLoading(true);
      setError(null);
      setDateError(null);

      try {
        const allHotels = await publicApi.listHotels();
        setHotels(allHotels);

        if (targetCheckIn || targetCheckOut) {
          if (!targetCheckIn || !targetCheckOut) {
            setDateError(t('hotels.dateErrorMissing'));
            setAvailabilityMap(null);
            return;
          }
          if (new Date(targetCheckIn) >= new Date(targetCheckOut)) {
            setDateError(t('hotels.dateErrorOrder'));
            setAvailabilityMap(null);
            return;
          }

          const avail = await publicApi.searchAvailability({
            checkIn: targetCheckIn,
            checkOut: targetCheckOut,
            city: targetCity.trim() || undefined,
            adultCount: Number(targetAdults) || 1,
            roomType: (targetRoomType || undefined) as RoomType | undefined,
            allocationMode: (targetMode || undefined) as AllocationMode | undefined,
          });
          const map = new Map<number, AvailabilityHotelResult>();
          for (const item of avail) {
            map.set(item.hotelId, item);
          }
          setAvailabilityMap(map);
        } else {
          setAvailabilityMap(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t('states.genericError'));
      } finally {
        setLoading(false);
      }
    },
    [adultCount, allocationMode, checkIn, checkOut, city, roomType, t]
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void runSearch({
        nextCheckIn: searchParams.get('checkIn') || '',
        nextCheckOut: searchParams.get('checkOut') || '',
        nextCity: searchParams.get('city') || '',
        nextRoomType: searchParams.get('roomType') || '',
        nextMode: searchParams.get('allocationMode') || '',
        nextAdults: searchParams.get('adultCount') || '1',
      });
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch();
  };

  const handleClear = () => {
    setSearchQuery('');
    setCity('');
    setCheckIn('');
    setCheckOut('');
    setRoomType('');
    setAllocationMode('');
    setAdultCount('1');
    void runSearch({
      nextCheckIn: '',
      nextCheckOut: '',
      nextCity: '',
      nextRoomType: '',
      nextMode: '',
      nextAdults: '1',
    });
  };

  const filteredHotels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cityFilter = city.trim().toLowerCase();

    return hotels.filter((hotel) => {
      if (availabilityMap && !availabilityMap.has(hotel.id)) {
        return false;
      }
      if (cityFilter && !hotel.city.toLowerCase().includes(cityFilter)) {
        return false;
      }
      if (q) {
        const localizedName = getLocalizedHotelName(hotel, locale).toLowerCase();
        const matchesName =
          localizedName.includes(q) ||
          hotel.name.toLowerCase().includes(q) ||
          hotel.city.toLowerCase().includes(q) ||
          (hotel.subCity?.toLowerCase().includes(q) ?? false);
        if (!matchesName) return false;
      }
      return true;
    });
  }, [availabilityMap, city, hotels, locale, searchQuery]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
          {t('hotels.pageTitle')}
        </h1>
        <p className="mt-1.5 text-sm text-zinc-600">{t('hotels.pageSubtitle')}</p>
      </div>

      {/* Filters & Availability Search */}
      <form
        noValidate
        onSubmit={handleSubmit}
        className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            name="searchQuery"
            label={t('hotels.filterSearch')}
            placeholder={t('hotels.filterSearchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <Input
            name="city"
            label={t('hotels.filterCity')}
            placeholder={t('home.searchCityPlaceholder')}
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
          <Input
            type="date"
            name="checkIn"
            label={t('hotels.filterCheckIn')}
            value={checkIn}
            min={getTodayIsoDate()}
            onChange={(e) => setCheckIn(e.target.value)}
          />
          <Input
            type="date"
            name="checkOut"
            label={t('hotels.filterCheckOut')}
            value={checkOut}
            min={checkIn || getTodayIsoDate()}
            onChange={(e) => setCheckOut(e.target.value)}
          />
          <Select
            name="roomType"
            label={t('hotels.filterRoomType')}
            value={roomType}
            onChange={(e) => setRoomType(e.target.value)}
            options={[
              { value: '', label: t('hotels.filterAllRoomTypes') },
              { value: 'SINGLE', label: t('status.ROOM_SINGLE') },
              { value: 'DOUBLE', label: t('status.ROOM_DOUBLE') },
              { value: 'TWIN', label: t('status.ROOM_TWIN') },
              { value: 'TRIPLE', label: t('status.ROOM_TRIPLE') },
              { value: 'SUITE', label: t('status.ROOM_SUITE') },
              { value: 'DORMITORY', label: t('status.ROOM_DORMITORY') },
            ]}
          />
          <Select
            name="allocationMode"
            label={t('hotels.filterMode')}
            value={allocationMode}
            onChange={(e) => setAllocationMode(e.target.value)}
            options={[
              { value: '', label: t('hotels.filterAllModes') },
              { value: 'ENTIRE_ROOM', label: t('hotels.entireRoomOption') },
              { value: 'BED', label: t('hotels.bedOption') },
            ]}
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
          <div className="flex items-end gap-2">
            <Button type="submit" className="flex-1">
              {t('hotels.searchAvailability')}
            </Button>
            <Button type="button" variant="secondary" onClick={handleClear}>
              {t('actions.clearFilters')}
            </Button>
          </div>
        </div>

        {dateError && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-600">
            {dateError}
          </p>
        )}
      </form>

      {/* Results Header */}
      <div className="mt-6 flex items-center justify-between text-xs font-medium text-zinc-600">
        <span>
          {availabilityMap ? t('hotels.showingAvailable') : t('hotels.showingDirectory')} (
          {filteredHotels.length})
        </span>
      </div>

      {/* Results Grid */}
      <div className="mt-4">
        {loading ? (
          <LoadingSpinner label={t('states.loading')} />
        ) : error ? (
          <ErrorState
            title={t('states.errorTitle')}
            message={error}
            retryLabel={t('actions.retry')}
            onRetry={() => void runSearch()}
          />
        ) : filteredHotels.length === 0 ? (
          <EmptyState
            title={t('states.empty')}
            description={availabilityMap ? t('hotels.noAvailability') : t('home.featuredEmpty')}
          />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredHotels.map((hotel) => (
              <HotelCard
                key={hotel.id}
                hotel={hotel}
                availability={availabilityMap?.get(hotel.id)}
                checkIn={checkIn || undefined}
                checkOut={checkOut || undefined}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function HotelsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900">
      <PublicHeader />
      <main className="flex-1">
        <Suspense fallback={<LoadingSpinner />}>
          <HotelsPageContent />
        </Suspense>
      </main>
      <PublicFooter />
    </div>
  );
}
