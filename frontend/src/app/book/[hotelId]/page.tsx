'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { ApiClientError } from '@/lib/api-client';
import { publicApi } from '@/services/public-api';
import {
  formatCurrency,
  formatDateRange,
  getLocalizedHotelName,
  getRoomTypeTranslationKey,
} from '@/lib/hotel-utils';
import type { Hotel } from '@/types/hotel';
import type { AllocationInput, AvailabilityHotelResult, Reservation } from '@/types/reservation';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { HoldCountdown } from '@/components/public/HoldCountdown';
import { PaymentProofForm } from '@/components/public/PaymentProofForm';
import { ReservationStatusBadge } from '@/components/public/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';

type BookingStep = 'GUEST_INFO' | 'REVIEW' | 'CONFIRMED';

function parseAllocationsParam(raw: string | null): AllocationInput[] {
  if (!raw) return [];
  try {
    const decoded = JSON.parse(decodeURIComponent(raw));
    if (!Array.isArray(decoded)) return [];
    return decoded.filter(
      (item): item is AllocationInput =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.roomId === 'number' &&
        (item.allocationMode === 'ENTIRE_ROOM' || item.allocationMode === 'BED')
    );
  } catch {
    return [];
  }
}

function BookHotelContent() {
  const params = useParams<{ hotelId: string }>();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { locale, t } = useLocale();

  const hotelId = Number(params.hotelId);
  const checkIn = searchParams.get('checkIn') || '';
  const checkOut = searchParams.get('checkOut') || '';
  const initialAdults = Number(searchParams.get('adultCount') || '1') || 1;
  const allocations = useMemo(
    () => parseAllocationsParam(searchParams.get('allocations')),
    [searchParams]
  );

  const [hotel, setHotel] = useState<Hotel | null>(null);
  const [availability, setAvailability] = useState<AvailabilityHotelResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [step, setStep] = useState<BookingStep>('GUEST_INFO');
  const [firstName, setFirstName] = useState(() => user?.firstName || '');
  const [lastName, setLastName] = useState(() => user?.lastName || '');
  const [email, setEmail] = useState(() => user?.email || '');
  const [phone, setPhone] = useState(() => user?.phone || '');
  const [adultCount, setAdultCount] = useState(String(initialAdults));
  const [childCount, setChildCount] = useState('0');
  const [specialRequests, setSpecialRequests] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdReservation, setCreatedReservation] = useState<Reservation | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!Number.isFinite(hotelId) || hotelId <= 0 || !checkIn || !checkOut) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const [hotelData, availData] = await Promise.all([
          publicApi.getHotel(hotelId),
          publicApi.searchAvailability({
            hotelId,
            checkIn,
            checkOut,
            adultCount: initialAdults,
          }),
        ]);
        if (!active) return;
        setHotel(hotelData);
        setAvailability(availData[0] || null);
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : t('states.genericError'));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [checkIn, checkOut, hotelId, initialAdults, t]);

  const resolvedSelections = useMemo(() => {
    if (!availability) return [];
    return allocations.map((alloc) => {
      const room = availability.rooms.find((r) => r.roomId === alloc.roomId);
      if (!room) {
        return {
          ...alloc,
          label: `Room #${alloc.roomId}`,
          price: 0,
        };
      }
      const roomLabel = `${t(getRoomTypeTranslationKey(room.roomType))}${room.roomNumber ? ` #${room.roomNumber}` : ''
        }`;
      if (alloc.allocationMode === 'ENTIRE_ROOM') {
        return {
          ...alloc,
          label: `${roomLabel} (${t('hotels.entireRoomOption')})`,
          price: room.entireRoomStayPrice ?? 0,
        };
      }
      const bed = room.availableBeds.find((b) => b.bedId === alloc.bedId);
      return {
        ...alloc,
        label: bed ? `${roomLabel} — ${bed.label}` : `${roomLabel} (${t('hotels.bedOption')})`,
        price: bed?.stayPrice ?? 0,
      };
    });
  }, [allocations, availability, t]);

  const estimatedTotal = useMemo(
    () => resolvedSelections.reduce((sum, item) => sum + item.price, 0),
    [resolvedSelections]
  );

  const validateGuestStep = (): boolean => {
    const errors: Record<string, string> = {};
    if (!firstName.trim()) {
      errors.firstName = t('booking.errFirstName');
    }
    if (!lastName.trim()) {
      errors.lastName = t('booking.errLastName');
    }
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedEmail && !trimmedPhone) {
      errors.contact = t('booking.errContact');
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = t('booking.errEmail');
    }
    if (trimmedPhone && trimmedPhone.length < 5) {
      errors.phone = t('booking.errPhone');
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleContinueToReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateGuestStep()) return;
    setStep('REVIEW');
  };

  const handleCreateReservation = async () => {
    if (isSubmitting || !hotel) return;
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const reservation = await publicApi.createOnlineReservation({
        hotelId: hotel.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        adultCount: Math.max(1, Number(adultCount) || 1),
        childCount: Math.max(0, Number(childCount) || 0),
        specialRequests: specialRequests.trim() || undefined,
        primaryGuest: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          isPrimary: true,
        },
        allocations,
      });
      setCreatedReservation(reservation);
      setStep('CONFIRMED');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError(t('states.genericError'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingSpinner label={t('states.loading')} />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <ErrorState title={t('states.errorTitle')} message={loadError} />
      </div>
    );
  }

  if (!hotel || !checkIn || !checkOut || allocations.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
          <p className="text-base font-medium text-zinc-800">{t('booking.errNoSelection')}</p>
          <Link
            href={Number.isFinite(hotelId) && hotelId > 0 ? `/hotels/${hotelId}` : '/hotels'}
            className="mt-4 inline-flex rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            {t('booking.changeDates')}
          </Link>
        </div>
      </div>
    );
  }

  const hotelName = getLocalizedHotelName(hotel, locale);
  const contactValue = email.trim() || phone.trim();

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
            {t('booking.pageTitle')}
          </h1>
          <p className="mt-1 text-sm text-zinc-600">{hotelName}</p>
        </div>
        {step !== 'CONFIRMED' && (
          <Link
            href={`/hotels/${hotel.id}?checkIn=${checkIn}&checkOut=${checkOut}`}
            className="text-sm font-medium text-emerald-700 hover:underline"
          >
            {t('booking.changeDates')}
          </Link>
        )}
      </div>

      {/* Stepper */}
      <ol className="mb-8 grid grid-cols-2 gap-2 text-xs font-medium sm:grid-cols-4">
        {[
          { key: 'SELECT', label: t('booking.step1'), active: false, done: true },
          {
            key: 'GUEST',
            label: t('booking.step2'),
            active: step === 'GUEST_INFO',
            done: step !== 'GUEST_INFO',
          },
          {
            key: 'REVIEW',
            label: t('booking.step3'),
            active: step === 'REVIEW',
            done: step === 'CONFIRMED',
          },
          {
            key: 'PAYMENT',
            label: t('booking.step4'),
            active: step === 'CONFIRMED',
            done: false,
          },
        ].map((item) => (
          <li
            key={item.key}
            className={`rounded-xl border px-3 py-2.5 text-center ${item.active
              ? 'border-emerald-600 bg-emerald-50 text-emerald-900 font-semibold'
              : item.done
                ? 'border-emerald-200 bg-white text-emerald-700'
                : 'border-zinc-200 bg-white text-zinc-500'
              }`}
          >
            {item.label}
          </li>
        ))}
      </ol>

      {/* Step 2: Guest Details */}
      {step === 'GUEST_INFO' && (
        <form
          onSubmit={handleContinueToReview}
          className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-lg font-semibold text-zinc-900">{t('booking.primaryGuestTitle')}</h2>

          {fieldErrors.contact && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {fieldErrors.contact}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              name="firstName"
              label={t('booking.firstName')}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              error={fieldErrors.firstName}
              required
            />
            <Input
              name="lastName"
              label={t('booking.lastName')}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              error={fieldErrors.lastName}
              required
            />
            <Input
              type="email"
              name="email"
              label={t('booking.email')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={fieldErrors.email}
            />
            <Input
              type="tel"
              name="phone"
              label={t('booking.phone')}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              error={fieldErrors.phone}
            />
          </div>

          <p className="text-xs text-zinc-500">{t('booking.contactHint')}</p>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              type="number"
              name="adultCount"
              label={t('booking.adults')}
              min={1}
              max={20}
              value={adultCount}
              onChange={(e) => setAdultCount(e.target.value)}
              required
            />
            <Input
              type="number"
              name="childCount"
              label={t('booking.children')}
              min={0}
              max={20}
              value={childCount}
              onChange={(e) => setChildCount(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="specialRequests" className="text-sm font-medium text-zinc-800">
              {t('booking.specialRequests')}
            </label>
            <textarea
              id="specialRequests"
              name="specialRequests"
              rows={3}
              value={specialRequests}
              onChange={(e) => setSpecialRequests(e.target.value)}
              placeholder={t('booking.specialRequestsPlaceholder')}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" size="lg">
              {t('actions.next')}
            </Button>
          </div>
        </form>
      )}

      {/* Step 3: Review & Submit */}
      {step === 'REVIEW' && (
        <div className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-zinc-900">{t('booking.reviewTitle')}</h2>

          {submitError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {submitError}
            </div>
          )}

          <dl className="grid gap-4 rounded-xl bg-zinc-50 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-zinc-500">{t('booking.stayDates')}</dt>
              <dd className="font-semibold text-zinc-900">{formatDateRange(checkIn, checkOut)}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">{t('booking.guestsSummary')}</dt>
              <dd className="font-semibold text-zinc-900">
                {firstName} {lastName} ({adultCount} {t('booking.adults')}, {childCount}{' '}
                {t('booking.children')})
              </dd>
            </div>
          </dl>

          <div>
            <h3 className="text-sm font-semibold text-zinc-900">{t('booking.selectedStay')}</h3>
            <ul className="mt-2 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
              {resolvedSelections.map((item) => (
                <li
                  key={`${item.roomId}-${item.allocationMode}-${item.bedId || 'room'}`}
                  className="flex items-center justify-between px-4 py-3 text-sm"
                >
                  <span className="text-zinc-800">{item.label}</span>
                  <span className="font-semibold text-zinc-900">
                    {item.price > 0 ? formatCurrency(item.price) : '-'}
                  </span>
                </li>
              ))}
            </ul>
            {estimatedTotal > 0 && (
              <div className="mt-3 flex flex-col space-y-2 text-base font-bold text-emerald-900">
                <div className="flex justify-between">
                  <span>{t('booking.accommodationAmount')}</span>
                  <span>{formatCurrency(estimatedTotal)}</span>
                </div>
                {/* Platform fee is a fixed 100 ETB for online bookings – fetched from backend after reservation creation.
                    For the review step we display the known constant. */}
                <div className="flex justify-between">
                  <span>{t('booking.platformFee')}</span>
                  <span>{formatCurrency(100)}</span>
                </div>
                <div className="flex justify-between border-t pt-2">
                  <span>{t('booking.totalLabel')}</span>
                  <span>{formatCurrency(estimatedTotal + 100)}</span>
                </div>
                <p className="text-xs text-emerald-700">
                  {t('booking.amountGuestPays')}: {formatCurrency(estimatedTotal)}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
            <p>{t('booking.commissionNote')}</p>
            <p className="font-medium">{t('booking.holdRuleNote')}</p>
          </div>

          <div className="flex flex-wrap justify-between gap-3">
            <Button type="button" variant="secondary" onClick={() => setStep('GUEST_INFO')}>
              {t('actions.back')}
            </Button>
            <Button
              type="button"
              size="lg"
              isLoading={isSubmitting}
              disabled={isSubmitting}
              onClick={() => void handleCreateReservation()}
            >
              {isSubmitting ? t('booking.submitting') : t('booking.confirmReservation')}
            </Button>
          </div>
        </div>
      )}

      {/* Step 4: Confirmation + Countdown + Payment Proof */}
      {step === 'CONFIRMED' && createdReservation && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-zinc-900">{t('booking.confirmedTitle')}</h2>
                <p className="mt-1 text-sm text-zinc-600">{createdReservation.hotel?.name || hotelName}</p>
              </div>
              <ReservationStatusBadge status={createdReservation.status} />
            </div>

            <dl className="mt-5 grid gap-4 rounded-xl bg-zinc-50 p-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-zinc-500">{t('booking.bookingRefLabel')}</dt>
                <dd className="font-mono text-base font-bold text-emerald-800" data-testid="booking-ref">
                  {createdReservation.bookingRef}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t('booking.stayDates')}</dt>
                <dd className="font-semibold text-zinc-900">
                  {formatDateRange(createdReservation.checkInDate, createdReservation.checkOutDate)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t('booking.amountGuestPays')}</dt>
                <dd className="font-bold text-emerald-900">
                  {formatCurrency(createdReservation.accommodationSubtotal, createdReservation.currency)}
                </dd>
              </div>
            </dl>

            <div className="mt-4">
              <HoldCountdown expiresAt={createdReservation.expiresAt} />
            </div>
          </div>

          <PaymentProofForm
            initialBookingRef={createdReservation.bookingRef}
            initialContact={contactValue}
            hotelName={createdReservation.hotel?.name || hotelName}
            hotelContactPhone={createdReservation.hotel?.contactPhone ?? hotel.contactPhone}
            hotelContactEmail={createdReservation.hotel?.contactEmail ?? hotel.contactEmail}
            paymentAccounts={createdReservation.hotel?.paymentAccounts ?? []}
            accommodationSubtotal={createdReservation.accommodationSubtotal}
            platformFeeAmount={createdReservation.platformFeeAmount}
            totalAmount={createdReservation.totalAmount}
            currency={createdReservation.currency}
          />
        </div>
      )}
    </div>
  );
}

export default function BookHotelPage() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900">
      <PublicHeader />
      <main className="flex-1">
        <Suspense fallback={<LoadingSpinner />}>
          <BookHotelContent />
        </Suspense>
      </main>
      <PublicFooter />
    </div>
  );
}
