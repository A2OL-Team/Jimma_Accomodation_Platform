'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from '@/i18n/LocaleContext';
import { adminApi } from '@/services/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type { AdminDashboardData } from '@/types/admin';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { ReservationStatusBadge } from '@/components/public/StatusBadge';
import type { ReservationStatus } from '@/types/reservation';

export default function AdminDashboardPage() {
  const { t } = useLocale();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getDashboard();
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="py-12">
        <LoadingSpinner label={t('states.loading')} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorState
        title={t('states.errorTitle')}
        message={error ?? t('states.genericError')}
        retryLabel={t('actions.retry')}
        onRetry={() => void loadDashboard()}
      />
    );
  }

  const cards = [
    { label: t('adminPortal.statTotalHotels'), value: String(data.hotels.total), href: '/admin/hotels' },
    { label: t('adminPortal.statApprovedHotels'), value: String(data.hotels.approved), href: '/admin/hotels' },
    { label: t('adminPortal.statPendingApprovals'), value: String(data.hotels.pendingApproval), href: '/admin/hotels' },
    { label: t('adminPortal.statTotalGuests'), value: String(data.guests.total), href: '/admin/users' },
    { label: t('adminPortal.statTotalReservations'), value: String(data.reservations.total), href: '/admin/reservations' },
    { label: t('adminPortal.statOnlineReservations'), value: String(data.reservations.online), href: '/admin/reservations' },
    { label: t('adminPortal.statVerifiedPayments'), value: String(data.payments.verified), href: '/admin/payments' },
    { label: t('adminPortal.statPendingPayments'), value: String(data.payments.pendingVerification), href: '/admin/payments' },
    {
      label: t('adminPortal.statOutstandingCommission'),
      value: `${data.commissions.outstanding} ${data.commissions.currency}`,
      href: '/admin/commissions',
    },
    {
      label: t('adminPortal.statPaidCommission'),
      value: `${data.commissions.paid} ${data.commissions.currency}`,
      href: '/admin/commissions',
    },
    {
      label: t('adminPortal.statWaivedCommission'),
      value: `${data.commissions.waived} ${data.commissions.currency}`,
      href: '/admin/commissions',
    },
    { label: t('adminPortal.statWalkInPhone'), value: String(data.reservations.walkInAndPhone), href: '/admin/reservations' },
  ];

  const statusEntries = Object.entries(data.reservations.byStatus) as Array<[ReservationStatus, number]>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">{t('adminPortal.navOverview')}</h1>
        <p className="mt-1 text-sm text-zinc-600">{t('adminPortal.platformLabel')}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs transition hover:border-emerald-300"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">{card.label}</p>
            <p className="mt-2 text-2xl font-bold text-zinc-900">{card.value}</p>
          </Link>
        ))}
      </div>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
        <h2 className="text-base font-semibold text-zinc-900">{t('adminPortal.statTotalReservations')}</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {statusEntries.map(([status, count]) => (
            <div
              key={status}
              className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2"
            >
              <ReservationStatusBadge status={status} />
              <span className="text-sm font-bold text-zinc-900">{count}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
