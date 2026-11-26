'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { hasPermission, isHotelManager } from '@/lib/permissions';
import { formatCurrency, formatDateRange } from '@/lib/hotel-utils';
import { hotelApi } from '@/services/hotel-api';
import type { HotelDashboardData } from '@/types/portal';
import { ReservationStatusBadge } from '@/components/public/StatusBadge';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';

export default function HotelDashboardPage() {
  const { user, hotelId } = useAuth();
  const { t } = useLocale();
  const isManager = isHotelManager(user);

  const [dashboard, setDashboard] = useState<HotelDashboardData | null>(null);
  const [loading, setLoading] = useState(isManager);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!hotelId || !isManager) return;
    setLoading(true);
    setError(null);
    try {
      const data = await hotelApi.getDashboard(hotelId);
      setDashboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [hotelId, isManager, t]);

  useEffect(() => {
    if (!isManager || !hotelId) return;
    const id = setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => clearTimeout(id);
  }, [hotelId, isManager, loadDashboard]);

  if (!isManager) {
    const shortcuts = [
      {
        href: '/hotel/reservations',
        label: t('hotelPortal.navReservations'),
        show: hasPermission(user, 'VIEW_RESERVATIONS'),
      },
      {
        href: '/hotel/reservations/manual',
        label: t('hotelPortal.navManualBooking'),
        show: hasPermission(user, 'RECORD_RESERVATION'),
      },
      {
        href: '/hotel/payments',
        label: t('hotelPortal.navPayments'),
        show: hasPermission(user, 'VIEW_PAYMENTS'),
      },
      {
        href: '/hotel/inventory',
        label: t('hotelPortal.navInventory'),
        show: true,
      },
    ].filter((s) => s.show);

    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-bold text-zinc-900">{t('hotelPortal.staffWelcomeTitle')}</h1>
          <p className="mt-2 text-sm text-zinc-600">{t('hotelPortal.staffWelcomeDesc')}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {shortcuts.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-2xl border border-zinc-200 bg-white p-5 font-semibold text-emerald-800 shadow-sm hover:border-emerald-300 hover:bg-emerald-50"
            >
              {item.label} →
            </Link>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
        {t('hotelPortal.navOverview')}
      </h1>

      {loading ? (
        <LoadingSpinner label={t('states.loading')} />
      ) : error ? (
        <ErrorState
          title={t('states.errorTitle')}
          message={error}
          retryLabel={t('actions.retry')}
          onRetry={() => void loadDashboard()}
        />
      ) : dashboard ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium text-zinc-500">{t('hotelPortal.statRooms')}</p>
              <p className="mt-2 text-2xl font-bold text-zinc-900">
                {dashboard.inventory.availableRooms} / {dashboard.inventory.totalRooms}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium text-zinc-500">{t('hotelPortal.statBeds')}</p>
              <p className="mt-2 text-2xl font-bold text-zinc-900">
                {dashboard.inventory.availableBeds} / {dashboard.inventory.totalBeds}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium text-zinc-500">{t('hotelPortal.statOccupancy')}</p>
              <p className="mt-2 text-2xl font-bold text-emerald-800">
                {dashboard.inventory.occupancyRate}%
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium text-zinc-500">
                {t('hotelPortal.statPendingPayments')}
              </p>
              <p className="mt-2 text-2xl font-bold text-amber-700">
                {dashboard.payments.pendingVerifications}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium text-zinc-500">
                {t('hotelPortal.statReservations')}
              </p>
              <p className="mt-2 text-2xl font-bold text-zinc-900">
                {dashboard.reservations.total}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium text-zinc-500">
                {t('hotelPortal.statCommissionPending')}
              </p>
              <p className="mt-2 text-2xl font-bold text-zinc-900">
                {formatCurrency(dashboard.commissions.pendingBalance, dashboard.commissions.currency)}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-zinc-900">
                {t('hotelPortal.recentReservations')}
              </h2>
              <Link
                href="/hotel/reservations"
                className="text-sm font-medium text-emerald-700 hover:underline"
              >
                {t('actions.viewDetails')} →
              </Link>
            </div>

            {dashboard.recentReservations.length === 0 ? (
              <div className="mt-4">
                <EmptyState title={t('states.empty')} />
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200 text-xs uppercase text-zinc-500">
                    <tr>
                      <th className="py-2 pr-4">{t('booking.bookingRefLabel')}</th>
                      <th className="py-2 pr-4">{t('booking.guestsSummary')}</th>
                      <th className="py-2 pr-4">{t('booking.stayDates')}</th>
                      <th className="py-2 pr-4">{t('booking.statusLabel')}</th>
                      <th className="py-2">{t('booking.totalLabel')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {dashboard.recentReservations.map((res) => (
                      <tr key={res.id}>
                        <td className="py-3 pr-4 font-mono font-semibold text-emerald-800">
                          {res.bookingRef}
                        </td>
                        <td className="py-3 pr-4">
                          {res.guests?.[0]
                            ? `${res.guests[0].firstName} ${res.guests[0].lastName}`
                            : '-'}
                        </td>
                        <td className="py-3 pr-4 text-zinc-600">
                          {formatDateRange(res.checkInDate, res.checkOutDate)}
                        </td>
                        <td className="py-3 pr-4">
                          <ReservationStatusBadge status={res.status} />
                        </td>
                        <td className="py-3 font-medium">
                          {formatCurrency(res.totalAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
