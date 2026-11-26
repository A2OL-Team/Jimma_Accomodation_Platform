'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLocale } from '@/i18n/LocaleContext';
import { adminApi } from '@/services/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type { Hotel } from '@/types/hotel';
import type {
  AdminPaymentReportResponse,
  AdminReservationReportResponse,
} from '@/types/admin';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';
import { PaymentStatusBadge, ReservationStatusBadge } from '@/components/public/StatusBadge';

type ReportTab = 'reservations' | 'payments';

export default function AdminReportsPage() {
  const { t } = useLocale();
  const [tab, setTab] = useState<ReportTab>('reservations');
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [hotelId, setHotelId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [resReport, setResReport] = useState<AdminReservationReportResponse | null>(null);
  const [payReport, setPayReport] = useState<AdminPaymentReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = {
        hotelId: hotelId ? Number(hotelId) : undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        limit: 20,
      };
      const [rRes, pRes, hList] = await Promise.all([
        adminApi.getReservationReport(params),
        adminApi.getPaymentReport(params),
        adminApi.listHotels(),
      ]);
      setResReport(rRes);
      setPayReport(pRes);
      setHotels(hList);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [fromDate, hotelId, toDate, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadReports();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadReports]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">{t('adminPortal.reportsTitle')}</h1>
        <p className="mt-1 text-sm text-zinc-600">{t('adminPortal.reportsSubtitle')}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Select
          label={t('adminPortal.filterHotel')}
          value={hotelId}
          onChange={(e) => setHotelId(e.target.value)}
          options={[
            { value: '', label: t('adminPortal.allHotels') },
            ...hotels.map((h) => ({ value: String(h.id), label: h.name })),
          ]}
        />
        <Input
          label={t('adminPortal.fromDate')}
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
        />
        <Input
          label={t('adminPortal.toDate')}
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
        />
        <div className="flex items-end">
          <Button className="w-full" onClick={() => void loadReports()}>
            {t('adminPortal.applyFilters')}
          </Button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-zinc-200 pb-3">
        <Button
          size="sm"
          variant={tab === 'reservations' ? 'primary' : 'secondary'}
          onClick={() => setTab('reservations')}
        >
          {t('hotelPortal.reservationReportsTab')}
        </Button>
        <Button
          size="sm"
          variant={tab === 'payments' ? 'primary' : 'secondary'}
          onClick={() => setTab('payments')}
        >
          {t('hotelPortal.paymentReportsTab')}
        </Button>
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
          onRetry={() => void loadReports()}
        />
      ) : tab === 'reservations' ? (
        !resReport || resReport.reservations.length === 0 ? (
          <EmptyState title={t('states.empty')} />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
                <p className="text-xs uppercase text-zinc-500">{t('adminPortal.statTotalReservations')}</p>
                <p className="mt-1 text-xl font-bold text-zinc-900">
                  {resReport.summary.totalReservations}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
                <p className="text-xs uppercase text-zinc-500">{t('booking.subtotalLabel')}</p>
                <p className="mt-1 text-xl font-bold text-zinc-900">
                  {resReport.summary.totalAccommodationSubtotal} {resReport.summary.currency}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
                <p className="text-xs uppercase text-zinc-500">{t('booking.totalLabel')}</p>
                <p className="mt-1 text-xl font-bold text-zinc-900">
                  {resReport.summary.totalAmount} {resReport.summary.currency}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
              <table className="min-w-full divide-y divide-zinc-200 text-sm">
                <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase text-zinc-500">
                  <tr>
                    <th className="px-4 py-3">{t('booking.bookingRefLabel')}</th>
                    <th className="px-4 py-3">{t('hotelPortal.hotelLabel')}</th>
                    <th className="px-4 py-3">{t('hotelPortal.bookingTypeLabel')}</th>
                    <th className="px-4 py-3">{t('booking.statusLabel')}</th>
                    <th className="px-4 py-3 text-right">{t('booking.totalLabel')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {resReport.reservations.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-medium text-zinc-900">{r.bookingRef}</td>
                      <td className="px-4 py-3 text-zinc-700">{r.hotel?.name ?? `#${r.hotelId}`}</td>
                      <td className="px-4 py-3 text-zinc-700">{r.bookingType}</td>
                      <td className="px-4 py-3">
                        <ReservationStatusBadge status={r.status} />
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-zinc-900">
                        {r.totalAmount} {r.currency}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : !payReport || payReport.payments.length === 0 ? (
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
              <p className="text-xs uppercase text-zinc-500">{t('adminPortal.totalPaymentsLabel')}</p>
              <p className="mt-1 text-xl font-bold text-zinc-900">{payReport.summary.totalPayments}</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
              <p className="text-xs uppercase text-zinc-500">{t('adminPortal.totalPaymentAmountLabel')}</p>
              <p className="mt-1 text-xl font-bold text-zinc-900">
                {payReport.summary.totalAmount} {payReport.summary.currency}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t('booking.bookingRefLabel')}</th>
                  <th className="px-4 py-3">{t('payment.method')}</th>
                  <th className="px-4 py-3">{t('payment.referenceNumber')}</th>
                  <th className="px-4 py-3">{t('booking.statusLabel')}</th>
                  <th className="px-4 py-3 text-right">{t('booking.totalLabel')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {payReport.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium text-zinc-900">
                      {p.reservation?.bookingRef ?? `#${p.id}`}
                    </td>
                    <td className="px-4 py-3 text-zinc-700">{p.method}</td>
                    <td className="px-4 py-3 text-xs text-zinc-600">{p.referenceNumber ?? '—'}</td>
                    <td className="px-4 py-3">
                      <PaymentStatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-zinc-900">
                      {p.amount} {p.currency}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
