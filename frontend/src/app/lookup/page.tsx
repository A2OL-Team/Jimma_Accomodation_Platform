'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale } from '@/i18n/LocaleContext';
import { ApiClientError } from '@/lib/api-client';
import { publicApi } from '@/services/public-api';
import { formatCurrency, formatDateRange, getRoomTypeTranslationKey } from '@/lib/hotel-utils';
import type { Reservation, ReservationStatus } from '@/types/reservation';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { HoldCountdown } from '@/components/public/HoldCountdown';
import { PaymentProofForm } from '@/components/public/PaymentProofForm';
import { PaymentStatusBadge, ReservationStatusBadge } from '@/components/public/StatusBadge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

const CANCELLABLE_STATUSES = new Set<ReservationStatus>([
  'PENDING_PAYMENT',
  'PENDING_VERIFICATION',
  'CONFIRMED',
]);

function LookupContent() {
  const searchParams = useSearchParams();
  const { t } = useLocale();

  const [bookingRef, setBookingRef] = useState(() => searchParams.get('bookingRef') || '');
  const [contact, setContact] = useState(() => searchParams.get('contact') || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reservation, setReservation] = useState<Reservation | null>(null);

  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelSuccess, setCancelSuccess] = useState(false);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCancelSuccess(false);
    setShowPaymentForm(false);

    if (!bookingRef.trim() || !contact.trim()) {
      setError(t('lookup.notFoundError'));
      return;
    }

    setLoading(true);
    try {
      const data = await publicApi.lookupReservation(bookingRef.trim(), contact.trim());
      setReservation(data);
    } catch (err) {
      setReservation(null);
      if (err instanceof ApiClientError && err.status === 404) {
        setError(t('lookup.notFoundError'));
      } else {
        setError(t('lookup.notFoundError'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCancel = () => {
    if (cancelReason.trim().length < 3) {
      setCancelError(t('lookup.cancelReasonError'));
      return;
    }
    setCancelError(null);
    setCancelDialogOpen(true);
  };

  const handleConfirmCancel = async () => {
    if (!reservation) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await publicApi.cancelReservation(reservation.bookingRef, {
        contact: contact.trim(),
        cancellationReason: cancelReason.trim(),
      });
      setReservation({ ...reservation, status: updated.status });
      setCancelSuccess(true);
      setCancelDialogOpen(false);
      setCancelReason('');
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : t('states.genericError'));
      setCancelDialogOpen(false);
    } finally {
      setCancelling(false);
    }
  };

  const canCancel = reservation ? CANCELLABLE_STATUSES.has(reservation.status) : false;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
          {t('lookup.pageTitle')}
        </h1>
        <p className="mt-1.5 text-sm text-zinc-600">{t('lookup.pageSubtitle')}</p>
      </div>

      <form
        onSubmit={handleLookup}
        className="mt-6 grid gap-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:grid-cols-3"
      >
        <Input
          name="bookingRef"
          label={t('lookup.bookingRef')}
          placeholder={t('lookup.bookingRefPlaceholder')}
          value={bookingRef}
          onChange={(e) => setBookingRef(e.target.value)}
          required
        />
        <Input
          name="contact"
          label={t('lookup.contact')}
          placeholder={t('lookup.contactPlaceholder')}
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          required
        />
        <div className="flex items-end">
          <Button type="submit" isLoading={loading} className="w-full">
            {t('lookup.searchBtn')}
          </Button>
        </div>
      </form>

      {error && (
        <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {cancelSuccess && (
        <div role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {t('lookup.cancelSuccess')}
        </div>
      )}

      {reservation && (
        <div className="mt-8 space-y-6">
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-4">
              <div>
                <h2 className="text-xl font-bold text-zinc-900">{t('lookup.detailsTitle')}</h2>
                <p className="mt-1 font-mono text-sm font-semibold text-emerald-800">
                  {reservation.bookingRef}
                </p>
              </div>
              <ReservationStatusBadge status={reservation.status} />
            </div>

            <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-zinc-500">{t('lookup.hotelInfo')}</dt>
                <dd className="font-semibold text-zinc-900">
                  {reservation.hotel?.name || '-'} ({reservation.hotel?.city || ''})
                </dd>
                {reservation.hotel?.contactPhone && (
                  <dd className="text-xs text-zinc-600">{reservation.hotel.contactPhone}</dd>
                )}
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t('booking.stayDates')}</dt>
                <dd className="font-semibold text-zinc-900">
                  {formatDateRange(reservation.checkInDate, reservation.checkOutDate)} (
                  {reservation.nights} {reservation.nights === 1 ? t('hotels.nightLabel') : t('hotels.nightsLabel')})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t('booking.amountGuestPays')}</dt>
                <dd className="font-bold text-emerald-900">
                  {formatCurrency(reservation.accommodationSubtotal, reservation.currency)}
                </dd>
                <dd className="text-xs text-zinc-500">
                  {t('booking.platformFee')}: {formatCurrency(reservation.platformFeeAmount, reservation.currency)} •{' '}
                  {t('booking.totalLabel')}: {formatCurrency(reservation.totalAmount, reservation.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t('booking.guestsSummary')}</dt>
                <dd className="font-semibold text-zinc-900">
                  {reservation.adultCount} {t('booking.adults')}, {reservation.childCount}{' '}
                  {t('booking.children')}
                </dd>
              </div>
            </dl>

            {reservation.status === 'PENDING_PAYMENT' && reservation.expiresAt && (
              <div className="mt-5">
                <HoldCountdown expiresAt={reservation.expiresAt} />
              </div>
            )}

            {/* Allocations */}
            {reservation.allocations && reservation.allocations.length > 0 && (
              <div className="mt-5">
                <h3 className="text-sm font-semibold text-zinc-900">{t('lookup.allocationsTitle')}</h3>
                <ul className="mt-2 space-y-1.5 text-sm text-zinc-700">
                  {reservation.allocations.map((alloc) => (
                    <li key={alloc.id} className="rounded-lg bg-zinc-50 px-3 py-2">
                      {alloc.room ? t(getRoomTypeTranslationKey(alloc.room.roomType)) : ''}{' '}
                      {alloc.room?.roomNumber ? `#${alloc.room.roomNumber}` : ''} —{' '}
                      {alloc.allocationMode === 'BED' && alloc.bed
                        ? `${t('hotels.bedOption')}: ${alloc.bed.label}`
                        : t('hotels.entireRoomOption')}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Payments */}
            <div className="mt-5 border-t border-zinc-100 pt-4">
              <h3 className="text-sm font-semibold text-zinc-900">{t('lookup.paymentInfo')}</h3>
              {reservation.payments && reservation.payments.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {reservation.payments.map((p) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                    >
                      <span>
                        {p.method} • {formatCurrency(p.amount, p.currency)}
                        {p.referenceNumber ? ` • ${p.referenceNumber}` : ''}
                      </span>
                      <PaymentStatusBadge status={p.status} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-zinc-500">{t('lookup.noPaymentsYet')}</p>
              )}

              {reservation.status === 'PENDING_PAYMENT' && (
                <div className="mt-4">
                  <Button type="button" onClick={() => setShowPaymentForm((prev) => !prev)}>
                    {t('lookup.uploadProofBtn')}
                  </Button>
                </div>
              )}
            </div>

            {/* Cancellation */}
            {canCancel && (
              <div className="mt-6 border-t border-zinc-100 pt-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <Input
                      name="cancelReason"
                      label={t('lookup.cancelReasonLabel')}
                      placeholder={t('lookup.cancelReasonPlaceholder')}
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      error={cancelError || undefined}
                    />
                  </div>
                  <Button type="button" variant="danger" onClick={handleOpenCancel}>
                    {t('lookup.cancelBtn')}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {showPaymentForm && reservation.status === 'PENDING_PAYMENT' && (
            <PaymentProofForm
              initialBookingRef={reservation.bookingRef}
              initialContact={contact}
              hotelName={reservation.hotel?.name}
              hotelContactPhone={reservation.hotel?.contactPhone}
              hotelContactEmail={reservation.hotel?.contactEmail}
              paymentAccounts={reservation.hotel?.paymentAccounts ?? []}
              accommodationSubtotal={reservation.accommodationSubtotal}
              platformFeeAmount={reservation.platformFeeAmount}
              totalAmount={reservation.totalAmount}
              currency={reservation.currency}
              onSubmitted={() => {
                setReservation((prev) =>
                  prev ? { ...prev, status: 'PENDING_VERIFICATION' } : prev
                );
                setShowPaymentForm(false);
              }}
            />
          )}
        </div>
      )}

      <ConfirmDialog
        open={cancelDialogOpen}
        title={t('lookup.cancelConfirmTitle')}
        description={t('lookup.cancelConfirmDesc')}
        confirmLabel={t('actions.confirm')}
        cancelLabel={t('actions.cancel')}
        variant="danger"
        isLoading={cancelling}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => setCancelDialogOpen(false)}
      />
    </div>
  );
}

export default function LookupPage() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900">
      <PublicHeader />
      <main className="flex-1">
        <Suspense fallback={<LoadingSpinner />}>
          <LookupContent />
        </Suspense>
      </main>
      <PublicFooter />
    </div>
  );
}
