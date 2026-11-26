'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLocale } from '@/i18n/LocaleContext';
import { adminApi } from '@/services/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type { Hotel } from '@/types/hotel';
import type { BookingType, Reservation, ReservationStatus } from '@/types/reservation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';
import { ReservationStatusBadge } from '@/components/public/StatusBadge';

export default function AdminReservationsPage() {
  const { t } = useLocale();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [hotelId, setHotelId] = useState('');
  const [status, setStatus] = useState<ReservationStatus | ''>('');
  const [bookingType, setBookingType] = useState<BookingType | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [sweeping, setSweeping] = useState(false);
  const [sweepMsg, setSweepMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [resList, hotelList] = await Promise.all([
        adminApi.listReservations({
          hotelId: hotelId ? Number(hotelId) : undefined,
          status: status || undefined,
          bookingType: bookingType || undefined,
          search: search.trim() || undefined,
          page,
          limit: 20,
        }),
        adminApi.listHotels(),
      ]);
      setReservations(resList.reservations);
      setTotalPages(Math.max(1, resList.totalPages));
      setHotels(hotelList);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [bookingType, hotelId, page, search, status, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const handleSweep = async () => {
    setSweeping(true);
    setSweepMsg(null);
    try {
      await adminApi.sweepExpiredReservations();
      setSweepMsg(t('adminPortal.sweepSuccess'));
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setSweeping(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">{t('adminPortal.reservationsTitle')}</h1>
          <p className="mt-1 text-sm text-zinc-600">{t('adminPortal.reservationsSubtitle')}</p>
        </div>
        <Button variant="secondary" isLoading={sweeping} onClick={() => void handleSweep()}>
          {t('adminPortal.sweepExpiredBtn')}
        </Button>
      </div>

      {sweepMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {sweepMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label={t('actions.search')}
          placeholder={t('hotelPortal.searchPlaceholder')}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label={t('adminPortal.filterHotel')}
          value={hotelId}
          onChange={(e) => {
            setHotelId(e.target.value);
            setPage(1);
          }}
          options={[
            { value: '', label: t('adminPortal.allHotels') },
            ...hotels.map((h) => ({ value: String(h.id), label: h.name })),
          ]}
        />
        <Select
          label={t('booking.statusLabel')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as ReservationStatus | '');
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
        <Select
          label={t('hotelPortal.bookingTypeLabel')}
          value={bookingType}
          onChange={(e) => {
            setBookingType(e.target.value as BookingType | '');
            setPage(1);
          }}
          options={[
            { value: '', label: t('hotelPortal.allTypes') },
            { value: 'ONLINE', label: 'ONLINE' },
            { value: 'WALK_IN', label: 'WALK_IN' },
            { value: 'PHONE', label: 'PHONE' },
          ]}
        />
      </div>

      {loading ? (
        <div className="py-12">
          <LoadingSpinner label={t('states.loading')} />
        </div>
      ) : error ? (
        <ErrorState
          title={t('states.errorTitle')}
          message={error}
          retryLabel={t('actions.retry')}
          onRetry={() => void loadData()}
        />
      ) : reservations.length === 0 ? (
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t('booking.bookingRefLabel')}</th>
                  <th className="px-4 py-3">{t('hotelPortal.hotelLabel')}</th>
                  <th className="px-4 py-3">{t('booking.stayDates')}</th>
                  <th className="px-4 py-3">{t('hotelPortal.bookingTypeLabel')}</th>
                  <th className="px-4 py-3">{t('booking.statusLabel')}</th>
                  <th className="px-4 py-3 text-right">{t('booking.totalLabel')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {reservations.map((r) => {
                  const primaryGuest = r.guests?.[0];
                  return (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-zinc-900">{r.bookingRef}</p>
                        <p className="text-xs text-zinc-500">
                          {primaryGuest
                            ? `${primaryGuest.firstName} ${primaryGuest.lastName}`
                            : '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-zinc-700">
                        {r.hotel?.name ?? `#${r.hotelId}`}
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-600">
                        {String(r.checkInDate).slice(0, 10)} → {String(r.checkOutDate).slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-zinc-700">{r.bookingType}</td>
                      <td className="px-4 py-3">
                        <ReservationStatusBadge status={r.status} />
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-zinc-900">
                        {r.totalAmount} {r.currency}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-600">
            <span>
              {t('myReservations.pageOf')} {page} {t('myReservations.ofLabel')} {totalPages}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                {t('myReservations.prevPage')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('myReservations.nextPage')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
