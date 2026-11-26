'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { hasPermission, isHotelManager } from '@/lib/permissions';
import { formatCurrency, formatDateRange, getRoomTypeTranslationKey } from '@/lib/hotel-utils';
import { hotelApi } from '@/services/hotel-api';
import type { BookingType, Reservation, ReservationStatus } from '@/types/reservation';
import { ReservationStatusBadge } from '@/components/public/StatusBadge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';

export default function HotelReservationsPage() {
  const { user, hotelId } = useAuth();
  const { t } = useLocale();

  const canView = isHotelManager(user) || hasPermission(user, 'VIEW_RESERVATIONS');
  const canCheckIn = isHotelManager(user) || hasPermission(user, 'MANAGE_CHECKIN');
  const canModifyStatus =
    isHotelManager(user) ||
    hasPermission(user, 'RECORD_RESERVATION') ||
    hasPermission(user, 'VIEW_RESERVATIONS');

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [bookingType, setBookingType] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Reservation | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const loadReservations = useCallback(async () => {
    if (!hotelId || !canView) return;
    setLoading(true);
    setError(null);
    try {
      const res = await hotelApi.listReservations(hotelId, {
        search: search.trim() || undefined,
        status: (status || undefined) as ReservationStatus | undefined,
        bookingType: (bookingType || undefined) as BookingType | undefined,
        page,
        limit: 15,
      });
      setReservations(res.reservations);
      setTotalPages(Math.max(1, res.totalPages || 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [bookingType, canView, hotelId, page, search, status, t]);

  useEffect(() => {
    if (!canView || !hotelId) return;
    const id = setTimeout(() => {
      void loadReservations();
    }, 0);
    return () => clearTimeout(id);
  }, [canView, hotelId, loadReservations]);

  const handleStatusChange = async (
    reservationId: number,
    nextStatus: ReservationStatus,
    cancellationReason?: string
  ) => {
    if (!hotelId) return;
    setActionError(null);
    setUpdatingId(reservationId);
    try {
      await hotelApi.updateReservationStatus(hotelId, reservationId, {
        status: nextStatus,
        ...(cancellationReason ? { cancellationReason } : {}),
      });
      setCancelTarget(null);
      setCancelReason('');
      await loadReservations();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setUpdatingId(null);
    }
  };

  if (!canView) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        {t('hotelPortal.accessDeniedHint')}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
        {t('hotelPortal.navReservations')}
      </h1>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          void loadReservations();
        }}
        className="grid gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:grid-cols-4"
      >
        <Input
          name="search"
          label={t('actions.search')}
          placeholder={t('hotelPortal.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          name="status"
          label={t('booking.statusLabel')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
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
          ]}
        />
        <Select
          name="bookingType"
          label={t('hotelPortal.bookingTypeLabel')}
          value={bookingType}
          onChange={(e) => {
            setBookingType(e.target.value);
            setPage(1);
          }}
          options={[
            { value: '', label: t('hotelPortal.allTypes') },
            { value: 'ONLINE', label: 'ONLINE' },
            { value: 'WALK_IN', label: 'WALK_IN' },
            { value: 'PHONE', label: 'PHONE' },
          ]}
        />
        <div className="flex items-end">
          <Button type="submit" className="w-full">
            {t('actions.search')}
          </Button>
        </div>
      </form>

      {actionError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {actionError}
        </div>
      )}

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
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="space-y-4">
          {reservations.map((res) => {
            const primaryGuest = res.guests?.find((g) => g.isPrimary) || res.guests?.[0];
            const isExpanded = expandedId === res.id;
            const isBusy = updatingId === res.id;

            return (
              <div
                key={res.id}
                className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-emerald-800">
                        {res.bookingRef}
                      </span>
                      <ReservationStatusBadge status={res.status} />
                      <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700">
                        {res.bookingType}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-zinc-900">
                      {primaryGuest ? `${primaryGuest.firstName} ${primaryGuest.lastName}` : '-'}
                      {primaryGuest?.phone ? ` • ${primaryGuest.phone}` : ''}
                    </p>
                    <p className="text-xs text-zinc-600">
                      {formatDateRange(res.checkInDate, res.checkOutDate)} •{' '}
                      {formatCurrency(res.totalAmount, res.currency)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setExpandedId(isExpanded ? null : res.id)}
                    >
                      {isExpanded ? t('myReservations.hideDetails') : t('myReservations.viewDetails')}
                    </Button>

                    {canCheckIn && res.status === 'CONFIRMED' && (
                      <Button
                        size="sm"
                        isLoading={isBusy}
                        onClick={() => void handleStatusChange(res.id, 'CHECKED_IN')}
                      >
                        {t('hotelPortal.checkInAction')}
                      </Button>
                    )}

                    {canCheckIn && res.status === 'CHECKED_IN' && (
                      <Button
                        size="sm"
                        isLoading={isBusy}
                        onClick={() => void handleStatusChange(res.id, 'CHECKED_OUT')}
                      >
                        {t('hotelPortal.checkOutAction')}
                      </Button>
                    )}

                    {canModifyStatus &&
                      (res.status === 'PENDING_PAYMENT' ||
                        res.status === 'PENDING_VERIFICATION' ||
                        res.status === 'CONFIRMED') && (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={isBusy}
                          onClick={() => {
                            setCancelTarget(res);
                            setCancelReason('');
                          }}
                        >
                          {t('hotelPortal.cancelAction')}
                        </Button>
                      )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-4 border-t border-zinc-100 pt-4 text-sm text-zinc-700">
                    {res.allocations && res.allocations.length > 0 && (
                      <ul className="space-y-1">
                        {res.allocations.map((a) => (
                          <li key={a.id}>
                            • {a.room ? t(getRoomTypeTranslationKey(a.room.roomType)) : ''}{' '}
                            {a.room?.roomNumber ? `#${a.room.roomNumber}` : ''} —{' '}
                            {a.allocationMode === 'BED' && a.bed
                              ? `${t('hotels.bedOption')}: ${a.bed.label}`
                              : t('hotels.entireRoomOption')}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-sm">
              <Button
                size="sm"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t('myReservations.prevPage')}
              </Button>
              <span>
                {t('myReservations.pageOf')} {page} {t('myReservations.ofLabel')} {totalPages}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                {t('myReservations.nextPage')}
              </Button>
            </div>
          )}
        </div>
      )}

      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-zinc-900">
              {t('lookup.cancelConfirmTitle')} ({cancelTarget.bookingRef})
            </h2>
            <div className="mt-4">
              <Input
                name="staffCancelReason"
                label={t('lookup.cancelReasonLabel')}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setCancelTarget(null)}>
                {t('actions.cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={cancelReason.trim().length < 3 || updatingId === cancelTarget.id}
                isLoading={updatingId === cancelTarget.id}
                onClick={() =>
                  void handleStatusChange(cancelTarget.id, 'CANCELLED', cancelReason.trim())
                }
              >
                {t('actions.confirm')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
