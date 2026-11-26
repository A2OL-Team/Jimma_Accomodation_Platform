'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale } from '@/i18n/LocaleContext';
import { publicApi } from '@/services/public-api';
import { getTodayIsoDate, getTomorrowIsoDate } from '@/lib/hotel-utils';
import type { Hotel } from '@/types/hotel';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { HotelCard } from '@/components/public/HotelCard';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { HeroCarousel } from '@/components/HeroCarousel';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

export default function HomePage() {
  const router = useRouter();
  const { t } = useLocale();

  const [checkIn, setCheckIn] = useState(() => getTodayIsoDate());
  const [checkOut, setCheckOut] = useState(() => getTomorrowIsoDate());
  const [city, setCity] = useState('');
  const [adultCount, setAdultCount] = useState('1');
  const [allocationMode, setAllocationMode] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);

  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHotels = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await publicApi.listHotels();
      setHotels(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const id = setTimeout(() => {
      void loadHotels();
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkIn || !checkOut) {
      setDateError(t('hotels.dateErrorMissing'));
      return;
    }
    if (new Date(checkIn) >= new Date(checkOut)) {
      setDateError(t('hotels.dateErrorOrder'));
      return;
    }
    setDateError(null);

    const params = new URLSearchParams();
    params.set('checkIn', checkIn);
    params.set('checkOut', checkOut);
    if (city.trim()) params.set('city', city.trim());
    if (adultCount) params.set('adultCount', adultCount);
    if (allocationMode) params.set('allocationMode', allocationMode);
    router.push(`/hotels?${params.toString()}`);
  };

  const featuredHotels = hotels.slice(0, 6);

  return (
    <div className="flex min-h-screen flex-col bg-warm-cream text-deep-espresso">
      <PublicHeader />

      <main className="flex-1">
        {/* Hero and Search Section */}
        <section className="relative overflow-hidden">
          <HeroCarousel />

          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-3xl">
              <span className="inline-flex items-center rounded-full bg-forest-green/80 px-3 py-1 text-xs font-semibold tracking-wide text-warm-cream ring-1 ring-forest-green/70">
                {t('home.heroBadge')}
              </span>

              <h1 className="mt-4 text-3xl font-bold tracking-tight text-deep-espresso sm:text-5xl">
                {t('home.heroTitle')}
              </h1>

              <p className="mt-4 text-base leading-relaxed text-deep-espresso sm:text-lg">
                {t('home.heroSubtitle')}
              </p>
            </div>

            {/* Search Form */}
            <form
              onSubmit={handleSearch}
              className="mt-8 rounded-2xl bg-warm-cream p-4 text-deep-espresso shadow-xl sm:p-6"
            >
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <Input
                  type="date"
                  name="checkIn"
                  label={t('home.searchCheckIn')}
                  value={checkIn}
                  min={getTodayIsoDate()}
                  onChange={(e) => setCheckIn(e.target.value)}
                  required
                />

                <Input
                  type="date"
                  name="checkOut"
                  label={t('home.searchCheckOut')}
                  value={checkOut}
                  min={checkIn || getTodayIsoDate()}
                  onChange={(e) => setCheckOut(e.target.value)}
                  required
                />

                <Input
                  type="text"
                  name="city"
                  label={t('home.searchCity')}
                  placeholder={t('home.searchCityPlaceholder')}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />

                <Select
                  name="allocationMode"
                  label={t('home.searchMode')}
                  value={allocationMode}
                  onChange={(e) => setAllocationMode(e.target.value)}
                  options={[
                    { value: '', label: t('home.searchModeAll') },
                    { value: 'ENTIRE_ROOM', label: t('hotels.entireRoomOption') },
                    { value: 'BED', label: t('hotels.bedOption') },
                  ]}
                />

                <div className="flex flex-col justify-end gap-1.5">
                  <Input
                    type="number"
                    name="adultCount"
                    label={t('home.searchGuests')}
                    min={1}
                    max={20}
                    value={adultCount}
                    onChange={(e) => setAdultCount(e.target.value)}
                  />
                </div>
              </div>

              {dateError && (
                <p role="alert" className="mt-3 text-sm font-medium text-red-600">
                  {dateError}
                </p>
              )}

              <div className="mt-4 flex justify-end">
                <Button
                  type="submit"
                  size="lg"
                  className="w-full bg-coffee-red text-white hover:bg-coffee-red/90 sm:w-auto"
                >
                  {t('home.searchCta')}
                </Button>
              </div>
            </form>
          </div>
        </section>

        {/* Featured Hotels */}
        ```

        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
                {t('home.featuredTitle')}
              </h2>
              <p className="mt-1.5 text-sm text-zinc-600">{t('home.featuredSubtitle')}</p>
            </div>
            <Link
              href="/hotels"
              className="text-sm font-semibold text-emerald-700 hover:text-emerald-800"
            >
              {t('home.viewAllHotels')} →
            </Link>
          </div>

          <div className="mt-8">
            {loading ? (
              <LoadingSpinner label={t('states.loading')} />
            ) : error ? (
              <ErrorState
                title={t('states.errorTitle')}
                message={error}
                retryLabel={t('actions.retry')}
                onRetry={() => void loadHotels()}
              />
            ) : featuredHotels.length === 0 ? (
              <EmptyState title={t('home.featuredEmpty')} />
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {featuredHotels.map((hotel) => (
                  <HotelCard key={hotel.id} hotel={hotel} />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* How Reservation Works */}
        <section className="border-y border-zinc-200 bg-white py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
                {t('home.howItWorksTitle')}
              </h2>
              <p className="mt-2 text-sm text-zinc-600">{t('home.howItWorksSubtitle')}</p>
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {[
                { title: t('home.step1Title'), desc: t('home.step1Desc') },
                { title: t('home.step2Title'), desc: t('home.step2Desc') },
                { title: t('home.step3Title'), desc: t('home.step3Desc') },
              ].map((step) => (
                <div
                  key={step.title}
                  className="rounded-2xl border border-zinc-200 bg-zinc-50 p-6"
                >
                  <h3 className="text-base font-semibold text-emerald-900">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-600">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Platform Benefits */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
            {t('home.benefitsTitle')}
          </h2>

          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { title: t('home.benefit1Title'), desc: t('home.benefit1Desc') },
              { title: t('home.benefit2Title'), desc: t('home.benefit2Desc') },
              { title: t('home.benefit3Title'), desc: t('home.benefit3Desc') },
              { title: t('home.benefit4Title'), desc: t('home.benefit4Desc') },
            ].map((benefit) => (
              <div
                key={benefit.title}
                className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
              >
                <h3 className="text-base font-semibold text-zinc-900">{benefit.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">{benefit.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Event-Related Accommodation Info */}
        <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-emerald-900 px-6 py-10 text-white sm:px-10 sm:py-12">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                <h2 className="text-2xl font-bold sm:text-3xl">{t('home.eventsTitle')}</h2>
                <p className="mt-3 text-sm leading-relaxed text-emerald-100 sm:text-base">
                  {t('home.eventsDesc')}
                </p>
              </div>
              <Link
                href="/hotels"
                className="inline-flex shrink-0 items-center justify-center rounded-xl bg-white px-6 py-3 text-sm font-semibold text-emerald-900 shadow-sm hover:bg-emerald-50"
              >
                {t('home.eventsCta')}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
