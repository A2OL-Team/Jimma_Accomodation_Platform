'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLocale } from '@/i18n/LocaleContext';
import { adminApi } from '@/services/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type { AdminAuditLogItem } from '@/types/admin';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';

export default function AdminAuditLogsPage() {
  const { t } = useLocale();
  const [logs, setLogs] = useState<AdminAuditLogItem[]>([]);
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actionFilter, setActionFilter] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listAuditLogs({
        action: actionFilter.trim() || undefined,
        entityType: entityTypeFilter.trim() || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        page,
        limit: 20,
      });
      setLogs(res.logs);
      setTotalPages(Math.max(1, res.totalPages));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [actionFilter, entityTypeFilter, fromDate, page, toDate, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLogs();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">{t('adminPortal.auditLogsTitle')}</h1>
        <p className="mt-1 text-sm text-zinc-600">{t('adminPortal.auditLogsSubtitle')}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label={t('hotelPortal.actionLabel')}
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          placeholder="commission.settled"
        />
        <Input
          label={t('adminPortal.entityTypeLabel')}
          value={entityTypeFilter}
          onChange={(e) => {
            setEntityTypeFilter(e.target.value);
            setPage(1);
          }}
          placeholder="Hotel"
        />
        <Input
          label={t('adminPortal.fromDate')}
          type="date"
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value);
            setPage(1);
          }}
        />
        <Input
          label={t('adminPortal.toDate')}
          type="date"
          value={toDate}
          onChange={(e) => {
            setToDate(e.target.value);
            setPage(1);
          }}
        />
      </div>

      {selectedLog && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-zinc-900">
              #{selectedLog.id} · {selectedLog.action}
            </h2>
            <Button size="sm" variant="secondary" onClick={() => setSelectedLog(null)}>
              {t('actions.close')}
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase text-zinc-500">
                {t('adminPortal.oldValuesLabel')}
              </p>
              <pre className="mt-1 overflow-x-auto rounded-lg bg-zinc-50 p-3 text-xs text-zinc-800">
                {JSON.stringify(selectedLog.oldValues ?? null, null, 2)}
              </pre>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-zinc-500">
                {t('adminPortal.newValuesLabel')}
              </p>
              <pre className="mt-1 overflow-x-auto rounded-lg bg-zinc-50 p-3 text-xs text-zinc-800">
                {JSON.stringify(selectedLog.newValues ?? null, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-12">
          <LoadingSpinner label={t('states.loading')} />
        </div>
      ) : error ? (
        <ErrorState
          title={t('states.errorTitle')}
          message={error}
          retryLabel={t('actions.retry')}
          onRetry={() => void loadLogs()}
        />
      ) : logs.length === 0 ? (
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t('hotelPortal.actionLabel')}</th>
                  <th className="px-4 py-3">{t('hotelPortal.entityLabel')}</th>
                  <th className="px-4 py-3">{t('hotelPortal.actorLabel')}</th>
                  <th className="px-4 py-3">{t('hotelPortal.dateLabel')}</th>
                  <th className="px-4 py-3 text-right">{t('actions.viewDetails')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 font-medium text-zinc-900">{log.action}</td>
                    <td className="px-4 py-3 text-zinc-700">
                      {log.entityType} {log.entityId ? `#${log.entityId}` : ''}
                    </td>
                    <td className="px-4 py-3 text-zinc-700">
                      {log.user?.email ?? (log.userId ? `User #${log.userId}` : 'System')}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-600">
                      {log.createdAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="secondary" onClick={() => setSelectedLog(log)}>
                        {t('adminPortal.viewDetailsBtn')}
                      </Button>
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
