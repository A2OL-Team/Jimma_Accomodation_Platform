'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { publicApi } from '@/services/public-api';
import { formatCurrency, formatDateRange, getRoomTypeTranslationKey } from '@/lib/hotel-utils';
import type { Reservation, ReservationStatus } from '@/types/reservation';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { HoldCountdown } from '@/components/public/HoldCountdown';
import { PaymentStatusBadge, ReservationStatusBadge } from '@/components/public/StatusBadge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';

const CANCELLABLE_STATUSES = new Set<ReservationStatus>([
  'PENDING_PAYMENT',
  'PENDING_VERIFICATION',
  'CONFIRMED',
]);

export default function MyReservationsPage() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { t } = useLocale();

  const [statusFilter, setStatusFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Reservation | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadReservations = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError(null);
    try {
      const res = await publicApi.listMyReservations({
        status: (statusFilter || undefined) as ReservationStatus | undefined,
        page,
        limit: 10,
      });
      setReservations(res.reservations);
      setTotalPages(Math.max(1, res.totalPages || 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, page, statusFilter, t]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const id = setTimeout(() => {
      void loadReservations();
    }, 0);
    return () => clearTimeout(id);
  }, [isAuthenticated, loadReservations]);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 3) {
      setCancelError(t('lookup.cancelReasonError'));
      return;
    }
    setCancelling(true);
    setCancelError(null);
    try {
      await publicApi.cancelReservation(cancelTarget.bookingRef, {
        cancellationReason: cancelReason.trim(),
      });
      setCancelTarget(null);
      setCancelReason('');
      await loadReservations();
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900">
      <PublicHeader />

      <main className="flex-1">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
                {t('myReservations.pageTitle')}
              </h1>
              <p className="mt-1.5 text-sm text-zinc-600">{t('myReservations.pageSubtitle')}</p>
            </div>
          </div>

          {authLoading ? (
            <div className="mt-8">
              <LoadingSpinner label={t('states.loading')} />
            </div>
          ) : !isAuthenticated || !user ? (
            <div className="mt-8 rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
              <h2 className="text-lg font-semibold text-zinc-900">
                {t('myReservations.signInPromptTitle')}
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm text-zinc-600">
                {t('myReservations.signInPromptDesc')}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link
                  href="/login"
                  className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-800"
                >
                  {t('nav.login')}
                </Link>
                <Link
                  href="/lookup"
                  className="rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
                >
                  {t('myReservations.goToLookup')}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-6 max-w-xs">
                <Select
                  name="statusFilter"
                  label={t('myReservations.filterStatus')}
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: t('myReservations.allStatuses') },
                    { value: 'PENDING_PAYMENT', label: t('status.PENDING_PAYMENT') },
                    { value: 'PENDING_VERIFICATION', label: t('status.PENDING_VERIFICATION') },
                    { value: 'CONFIRMED', label: t('status.CONFIRMED') },
                    { value: 'CHECKED_IN', label: t('status.CHECKED_IN') },
                    { value: 'CHECKED_OUT', label: t('status.CHECKED_OUT') },
                    { value: 'CANCELLED', label: t('status.CANCELLED') },
                    { value: 'EXPIRED', label: t('status.EXPIRED') },
                    { value: 'REJECTED', label: t('status.REJECTED') },
                  ]}
                />
              </div>

              <div className="mt-6">
                {loading ? (
                  <LoadingSpinner label={t('states.loading')} />
                ) : error ? (
                  <ErrorState
                    title={t('states.errorTitle')}
                    message={error}
                    retryLabel={t('actions.retry')}
                    onRetry={() => void loadReservations()}
                  />
                ) : reservations.length === 0 ? (
                  <EmptyState
                    title={t('myReservations.emptyTitle')}
                    description={t('myReservations.emptyDesc')}
                  />
                ) : (
                  <div className="space-y-4">
                    {reservations.map((res) => {
                      const isExpanded = expandedId === res.id;
                      const canCancel = CANCELLABLE_STATUSES.has(res.status);
                      const latestPayment = res.payments?.[0];

                      return (
                        <article
                          key={res.id}
                          className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="font-mono text-sm font-bold text-emerald-800">
                                  {res.bookingRef}
                                </span>
                                <ReservationStatusBadge status={res.status} />
                                {latestPayment && <PaymentStatusBadge status={latestPayment.status} />}
                              </div>
                              <h2 className="mt-2 text-lg font-semibold text-zinc-900">
                                {res.hotel?.name || '-'}
                              </h2>
                              <p className="text-sm text-zinc-600">
                                {formatDateRange(res.checkInDate, res.checkOutDate)} •{' '}
                                {formatCurrency(res.totalAmount, res.currency)}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setExpandedId(isExpanded ? null : res.id)}
                              >
                                {isExpanded
                                  ? t('myReservations.hideDetails')
                                  : t('myReservations.viewDetails')}
                              </Button>
                              {res.status === 'PENDING_PAYMENT' && (
                                <Link
                                  href={`/lookup?bookingRef=${encodeURIComponent(res.bookingRef)}&contact=${encodeURIComponent(
                                    user.email || user.phone || ''
                                  )}`}
                                  className="rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800"
                                >
                                  {t('lookup.uploadProofBtn')}
                                </Link>
                              )}
                              {canCancel && (
                                <Button
                                  type="button"
                                  variant="danger"
                                  size="sm"
                                  onClick={() => {
                                    setCancelTarget(res);
                                    setCancelReason('');
                                    setCancelError(null);
                                  }}
                                >
                                  {t('myReservations.cancelBooking')}
                                </Button>
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="mt-4 space-y-4 border-t border-zinc-100 pt-4 text-sm">
                              {res.status === 'PENDING_PAYMENT' && res.expiresAt && (
                                <HoldCountdown expiresAt={res.expiresAt} />
                              )}

                              {res.allocations && res.allocations.length > 0 && (
                                <div>
                                  <h3 className="font-semibold text-zinc-900">
                                    {t('lookup.allocationsTitle')}
                                  </h3>
                                  <ul className="mt-1.5 space-y-1 text-zinc-700">
                                    {res.allocations.map((alloc) => (
                                      <li key={alloc.id}>
                                        • {alloc.room ? t(getRoomTypeTranslationKey(alloc.room.roomType)) : ''}{' '}
                                        {alloc.room?.roomNumber ? `#${alloc.room.roomNumber}` : ''} —{' '}
                                        {alloc.allocationMode === 'BED' && alloc.bed
                                          ? `${t('hotels.bedOption')}: ${alloc.bed.label}`
                                          : t('hotels.entireRoomOption')}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}

                    {totalPages > 1 && (
                      <div className="flex items-center justify-between pt-4 text-sm">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          {t('myReservations.prevPage')}
                        </Button>
                        <span className="text-zinc-600">
                          {t('myReservations.pageOf')} {page} {t('myReservations.ofLabel')} {totalPages}
                        </span>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={page >= totalPages}
                          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        >
                          {t('myReservations.nextPage')}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </main>

      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-zinc-900">{t('lookup.cancelConfirmTitle')}</h2>
            <p className="mt-1 text-sm text-zinc-600">
              {cancelTarget.bookingRef} — {t('lookup.cancelConfirmDesc')}
            </p>
            <div className="mt-4">
              <Input
                name="cancelReasonModal"
                label={t('lookup.cancelReasonLabel')}
                placeholder={t('lookup.cancelReasonPlaceholder')}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                error={cancelError || undefined}
              />
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <Button
                type="button"
                variant="secondary"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
              >
                {t('actions.cancel')}
              </Button>
              <Button
                type="button"
                variant="danger"
                isLoading={cancelling}
                onClick={() => void handleConfirmCancel()}
              >
                {t('actions.confirm')}
              </Button>
            </div>
          </div>
        </div>
      )}

      <PublicFooter />
    </div>
  );
}
