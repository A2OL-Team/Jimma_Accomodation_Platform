'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { hasPermission, isHotelManager } from '@/lib/permissions';
import { formatCurrency } from '@/lib/hotel-utils';
import { hotelApi } from '@/services/hotel-api';
import type { PaymentStatus } from '@/types/payment';
import type { HotelPaymentItem } from '@/types/portal';
import { PaymentStatusBadge } from '@/components/public/StatusBadge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';

export default function HotelPaymentsPage() {
  const { user, hotelId } = useAuth();
  const { t } = useLocale();

  const canView = isHotelManager(user) || hasPermission(user, 'VIEW_PAYMENTS');
  const canManage = isHotelManager(user) || hasPermission(user, 'MANAGE_PAYMENTS');

  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [payments, setPayments] = useState<HotelPaymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [verifyTarget, setVerifyTarget] = useState<HotelPaymentItem | null>(null);
  const [rejectTarget, setRejectTarget] = useState<HotelPaymentItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [loadingReceiptId, setLoadingReceiptId] = useState<number | null>(null);

  const loadPayments = useCallback(async () => {
    if (!hotelId || !canView) return;
    setLoading(true);
    setError(null);
    try {
      const res = await hotelApi.listPayments(hotelId, {
        status: (statusFilter || undefined) as PaymentStatus | undefined,
        page: 1,
        limit: 25,
      });
      setPayments(res.payments);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [canView, hotelId, statusFilter, t]);

  useEffect(() => {
    if (!canView || !hotelId) return;
    const id = setTimeout(() => {
      void loadPayments();
    }, 0);
    return () => clearTimeout(id);
  }, [canView, hotelId, loadPayments]);

  const handleVerify = async () => {
    if (!hotelId || !verifyTarget) return;
    setProcessing(true);
    setActionError(null);
    try {
      await hotelApi.verifyPayment(hotelId, verifyTarget.id);
      setVerifyTarget(null);
      await loadPayments();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
      setVerifyTarget(null);
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!hotelId || !rejectTarget || rejectReason.trim().length < 3) return;
    setProcessing(true);
    setActionError(null);
    try {
      await hotelApi.rejectPayment(hotelId, rejectTarget.id, rejectReason.trim());
      setRejectTarget(null);
      setRejectReason('');
      await loadPayments();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
      setRejectTarget(null);
    } finally {
      setProcessing(false);
    }
  };

  const handleViewReceipt = async (payment: HotelPaymentItem) => {
    if (!hotelId || loadingReceiptId === payment.id) return;
    setActionError(null);
    setLoadingReceiptId(payment.id);
    try {
      const blob = await hotelApi.fetchReceiptBlob(hotelId, payment.id);
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoadingReceiptId(null);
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
          {t('hotelPortal.paymentPendingTitle')}
        </h1>
        <div className="w-56">
          <Select
            name="paymentStatusFilter"
            label={t('booking.statusLabel')}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: t('myReservations.allStatuses') },
              { value: 'SUBMITTED', label: t('status.PAYMENT_SUBMITTED') },
              { value: 'PENDING', label: t('status.PAYMENT_PENDING') },
              { value: 'VERIFIED', label: t('status.PAYMENT_VERIFIED') },
              { value: 'REJECTED', label: t('status.PAYMENT_REJECTED') },
            ]}
          />
        </div>
      </div>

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
          onRetry={() => void loadPayments()}
        />
      ) : payments.length === 0 ? (
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="space-y-4">
          {payments.map((payment) => {
            const isDecided = payment.status === 'VERIFIED' || payment.status === 'REJECTED';
            return (
              <div
                key={payment.id}
                className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-emerald-800">
                        {payment.reservation?.bookingRef || `#${payment.reservationId}`}
                      </span>
                      <PaymentStatusBadge status={payment.status} />
                      <span className="text-xs font-medium text-zinc-600">{payment.method}</span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-zinc-900">
                      {formatCurrency(payment.amount, payment.currency)}
                      {payment.referenceNumber ? ` • Ref: ${payment.referenceNumber}` : ''}
                    </p>
                    {payment.rejectionReason && (
                      <p className="mt-1 text-xs text-red-600">{payment.rejectionReason}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {hotelId && payment.hasReceipt && (
                      <Button
                        size="sm"
                        variant="secondary"
                        isLoading={loadingReceiptId === payment.id}
                        disabled={loadingReceiptId === payment.id}
                        onClick={() => void handleViewReceipt(payment)}
                      >
                        {t('hotelPortal.viewReceipt')}
                      </Button>
                    )}
                    {canManage && !isDecided && (
                      <>
                        <Button size="sm" onClick={() => setVerifyTarget(payment)}>
                          {t('hotelPortal.verifyBtn')}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setRejectTarget(payment);
                            setRejectReason('');
                          }}
                        >
                          {t('hotelPortal.rejectBtn')}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(verifyTarget)}
        title={t('hotelPortal.verifyConfirmTitle')}
        description={t('hotelPortal.verifyConfirmDesc')}
        confirmLabel={t('actions.confirm')}
        cancelLabel={t('actions.cancel')}
        isLoading={processing}
        onConfirm={() => void handleVerify()}
        onCancel={() => setVerifyTarget(null)}
      />

      {rejectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-zinc-900">
              {t('hotelPortal.rejectConfirmTitle')}
            </h2>
            <p className="mt-1 text-sm text-zinc-600">{t('hotelPortal.rejectConfirmDesc')}</p>
            <div className="mt-4">
              <Input
                name="rejectReason"
                label={t('hotelPortal.rejectReasonLabel')}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setRejectTarget(null)}>
                {t('actions.cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={rejectReason.trim().length < 3 || processing}
                isLoading={processing}
                onClick={() => void handleReject()}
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
