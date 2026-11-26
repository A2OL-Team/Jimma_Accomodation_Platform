'use client';

import React from 'react';
import { useLocale, type TranslationKey } from '@/i18n/LocaleContext';
import type { PaymentStatus } from '@/types/payment';
import type { ReservationStatus } from '@/types/reservation';

const reservationStyleMap: Record<ReservationStatus, { className: string; key: TranslationKey }> = {
  PENDING_PAYMENT: {
    className: 'bg-amber-50 text-amber-800 border-amber-200',
    key: 'status.PENDING_PAYMENT',
  },
  PENDING_VERIFICATION: {
    className: 'bg-blue-50 text-blue-800 border-blue-200',
    key: 'status.PENDING_VERIFICATION',
  },
  CONFIRMED: {
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    key: 'status.CONFIRMED',
  },
  REJECTED: {
    className: 'bg-red-50 text-red-800 border-red-200',
    key: 'status.REJECTED',
  },
  EXPIRED: {
    className: 'bg-zinc-100 text-zinc-700 border-zinc-300',
    key: 'status.EXPIRED',
  },
  CANCELLED: {
    className: 'bg-zinc-100 text-zinc-700 border-zinc-300',
    key: 'status.CANCELLED',
  },
  CHECKED_IN: {
    className: 'bg-teal-50 text-teal-800 border-teal-200',
    key: 'status.CHECKED_IN',
  },
  CHECKED_OUT: {
    className: 'bg-slate-100 text-slate-800 border-slate-300',
    key: 'status.CHECKED_OUT',
  },
  NO_SHOW: {
    className: 'bg-rose-50 text-rose-800 border-rose-200',
    key: 'status.NO_SHOW',
  },
};

const paymentStyleMap: Record<PaymentStatus, { className: string; key: TranslationKey }> = {
  PENDING: {
    className: 'bg-amber-50 text-amber-800 border-amber-200',
    key: 'status.PAYMENT_PENDING',
  },
  SUBMITTED: {
    className: 'bg-blue-50 text-blue-800 border-blue-200',
    key: 'status.PAYMENT_SUBMITTED',
  },
  VERIFIED: {
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    key: 'status.PAYMENT_VERIFIED',
  },
  REJECTED: {
    className: 'bg-red-50 text-red-800 border-red-200',
    key: 'status.PAYMENT_REJECTED',
  },
};

export function ReservationStatusBadge({ status }: { status: ReservationStatus }) {
  const { t } = useLocale();
  const cfg = reservationStyleMap[status];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.className}`}
    >
      {t(cfg.key)}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { t } = useLocale();
  const cfg = paymentStyleMap[status];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.className}`}
    >
      {t(cfg.key)}
    </span>
  );
}
