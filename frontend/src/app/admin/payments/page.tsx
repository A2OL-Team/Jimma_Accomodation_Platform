'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLocale } from '@/i18n/LocaleContext';
import { adminApi } from '@/services/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type { Hotel } from '@/types/hotel';
import type { AdminPaymentReportItem } from '@/types/admin';
import type { PaymentMethod, PaymentStatus } from '@/types/payment';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';
import { PaymentStatusBadge } from '@/components/public/StatusBadge';

export default function AdminPaymentsPage() {
  const { t } = useLocale();
  const [payments, setPayments] = useState<AdminPaymentReportItem[]>([]);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [summary, setSummary] = useState<{ totalPayments: number; totalAmount: number; currency: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [hotelId, setHotelId] = useState('');
  const [status, setStatus] = useState<PaymentStatus | ''>('');
  const [method, setMethod] = useState<PaymentMethod | ''>('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reportRes, hotelList] = await Promise.all([
        adminApi.getPaymentReport({
          hotelId: hotelId ? Number(hotelId) : undefined,
          status: status || undefined,
          method: method || undefined,
          page,
          limit: 20,
        }),
        adminApi.listHotels(),
      ]);
      setPayments(reportRes.payments);
      setSummary(reportRes.summary);
      setTotalPages(Math.max(1, reportRes.totalPages));
      setHotels(hotelList);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [hotelId, method, page, status, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const hotelNameById = new Map(hotels.map((h) => [h.id, h.name]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">{t('adminPortal.paymentsTitle')}</h1>
        <p className="mt-1 text-sm text-zinc-600">{t('adminPortal.paymentsSubtitle')}</p>
      </div>

      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium uppercase text-zinc-500">
              {t('adminPortal.totalPaymentsLabel')}
            </p>
            <p className="mt-1 text-2xl font-bold text-zinc-900">{summary.totalPayments}</p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium uppercase text-zinc-500">
              {t('adminPortal.totalPaymentAmountLabel')}
            </p>
            <p className="mt-1 text-2xl font-bold text-zinc-900">
              {summary.totalAmount} {summary.currency}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
            setStatus(e.target.value as PaymentStatus | '');
            setPage(1);
          }}
          options={[
            { value: '', label: t('adminPortal.allStatuses') },
            { value: 'PENDING', label: t('status.PAYMENT_PENDING') },
            { value: 'SUBMITTED', label: t('status.PAYMENT_SUBMITTED') },
            { value: 'VERIFIED', label: t('status.PAYMENT_VERIFIED') },
            { value: 'REJECTED', label: t('status.PAYMENT_REJECTED') },
          ]}
        />
        <Select
          label={t('payment.method')}
          value={method}
          onChange={(e) => {
            setMethod(e.target.value as PaymentMethod | '');
            setPage(1);
          }}
          options={[
            { value: '', label: t('hotelPortal.allTypes') },
            { value: 'TELEBIRR', label: t('payment.methodTelebirr') },
            { value: 'CBE_BIRR', label: t('payment.methodCbeBirr') },
            { value: 'BANK_TRANSFER', label: t('payment.methodBankTransfer') },
            { value: 'CASH', label: t('payment.methodCash') },
            { value: 'OTHER', label: t('payment.methodOther') },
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
      ) : payments.length === 0 ? (
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t('booking.bookingRefLabel')}</th>
                  <th className="px-4 py-3">{t('hotelPortal.hotelLabel')}</th>
                  <th className="px-4 py-3">{t('payment.method')}</th>
                  <th className="px-4 py-3">{t('payment.referenceNumber')}</th>
                  <th className="px-4 py-3">{t('booking.statusLabel')}</th>
                  <th className="px-4 py-3 text-right">{t('booking.totalLabel')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium text-zinc-900">
                      {p.reservation?.bookingRef ?? `#${p.id}`}
                    </td>
                    <td className="px-4 py-3 text-zinc-700">
                      {p.reservation?.hotelId
                        ? hotelNameById.get(p.reservation.hotelId) ?? `#${p.reservation.hotelId}`
                        : '—'}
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

          <div className="flex items-center justify-between text-xs text-zinc-600">
            <span>
              {t('myReservations.pageOf')} {page} {t('myReservations.ofLabel')} {totalPages}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((v) => v - 1)}>
                {t('myReservations.prevPage')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((v) => v + 1)}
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
