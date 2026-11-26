'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { isHotelManager } from '@/lib/permissions';
import { formatCurrency } from '@/lib/hotel-utils';
import { hotelApi } from '@/services/hotel-api';
import type { AuditLogItem, HotelCommissionsResponse } from '@/types/portal';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

type ReportTab = 'COMMISSIONS' | 'AUDIT_LOGS';

export default function HotelReportsPage() {
  const { user, hotelId } = useAuth();
  const { t } = useLocale();
  const isManager = isHotelManager(user);

  const [tab, setTab] = useState<ReportTab>('COMMISSIONS');
  const [commissions, setCommissions] = useState<HotelCommissionsResponse | null>(null);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!hotelId || !isManager) return;
    setLoading(true);
    setError(null);
    try {
      const [commData, logData] = await Promise.all([
        hotelApi.listCommissions(hotelId, { page: 1, limit: 25 }),
        hotelApi.listAuditLogs(hotelId, { page: 1, limit: 25 }),
      ]);
      setCommissions(commData);
      setLogs(logData.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [hotelId, isManager, t]);

  useEffect(() => {
    if (!hotelId || !isManager) return;
    const id = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(id);
  }, [hotelId, isManager, loadData]);

  if (!isManager) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        {t('hotelPortal.accessDeniedHint')}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
          {t('hotelPortal.reportsTitle')}
        </h1>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={tab === 'COMMISSIONS' ? 'primary' : 'secondary'}
            onClick={() => setTab('COMMISSIONS')}
          >
            {t('hotelPortal.commissionsTab')}
          </Button>
          <Button
            size="sm"
            variant={tab === 'AUDIT_LOGS' ? 'primary' : 'secondary'}
            onClick={() => setTab('AUDIT_LOGS')}
          >
            {t('hotelPortal.auditLogsTab')}
          </Button>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner label={t('states.loading')} />
      ) : error ? (
        <ErrorState
          title={t('states.errorTitle')}
          message={error}
          retryLabel={t('actions.retry')}
          onRetry={() => void loadData()}
        />
      ) : tab === 'COMMISSIONS' && commissions ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs text-zinc-500">{t('hotelPortal.commissionPending')}</p>
              <p className="mt-1 text-xl font-bold text-amber-700">
                {formatCurrency(commissions.summary.pendingBalance, commissions.summary.currency)}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs text-zinc-500">{t('hotelPortal.commissionPaid')}</p>
              <p className="mt-1 text-xl font-bold text-emerald-800">
                {formatCurrency(commissions.summary.paidTotal, commissions.summary.currency)}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs text-zinc-500">{t('hotelPortal.commissionWaived')}</p>
              <p className="mt-1 text-xl font-bold text-zinc-700">
                {formatCurrency(commissions.summary.waivedTotal, commissions.summary.currency)}
              </p>
            </div>
          </div>

          {commissions.records.length === 0 ? (
            <EmptyState title={t('states.empty')} />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 text-xs uppercase text-zinc-500">
                  <tr>
                    <th className="py-2 pr-4">{t('booking.bookingRefLabel')}</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2 pr-4">{t('booking.statusLabel')}</th>
                    <th className="py-2">{t('hotelPortal.dateLabel')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {commissions.records.map((rec) => (
                    <tr key={rec.id}>
                      <td className="py-3 pr-4 font-mono font-semibold text-emerald-800">
                        {rec.reservation?.bookingRef || `#${rec.reservationId}`}
                      </td>
                      <td className="py-3 pr-4">{formatCurrency(rec.feeAmount, rec.currency)}</td>
                      <td className="py-3 pr-4 font-medium">{rec.status}</td>
                      <td className="py-3 text-zinc-600">{rec.createdAt.slice(0, 10)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
          {logs.length === 0 ? (
            <EmptyState title={t('states.empty')} />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-xs uppercase text-zinc-500">
                <tr>
                  <th className="py-2 pr-4">{t('hotelPortal.actionLabel')}</th>
                  <th className="py-2 pr-4">{t('hotelPortal.entityLabel')}</th>
                  <th className="py-2 pr-4">{t('hotelPortal.actorLabel')}</th>
                  <th className="py-2">{t('hotelPortal.dateLabel')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 pr-4 font-mono text-xs font-semibold">{log.action}</td>
                    <td className="py-3 pr-4">
                      {log.entityType} {log.entityId ? `#${log.entityId}` : ''}
                    </td>
                    <td className="py-3 pr-4 text-zinc-600">{log.user?.email || 'System'}</td>
                    <td className="py-3 text-zinc-600">{log.createdAt.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
