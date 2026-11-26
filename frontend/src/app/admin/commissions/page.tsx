'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLocale } from '@/i18n/LocaleContext';
import { adminApi } from '@/services/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type {
  AdminCommissionRecord,
  AdminHotelBalance,
  AdminSettlementRecord,
} from '@/types/admin';
import type { FeeSettlementStatus } from '@/types/payment';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';

type ActiveTab = 'balances' | 'records' | 'settlements';

export default function AdminCommissionsPage() {
  const { t } = useLocale();
  const [tab, setTab] = useState<ActiveTab>('balances');
  const [balances, setBalances] = useState<AdminHotelBalance[]>([]);
  const [records, setRecords] = useState<AdminCommissionRecord[]>([]);
  const [settlements, setSettlements] = useState<AdminSettlementRecord[]>([]);
  const [summary, setSummary] = useState<{
    pendingBalance: number;
    paidTotal: number;
    waivedTotal: number;
    currency: string;
  } | null>(null);
  const [statusFilter, setStatusFilter] = useState<FeeSettlementStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Settle modal state
  const [settleTarget, setSettleTarget] = useState<AdminHotelBalance | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settlementRef, setSettlementRef] = useState('');
  const [settlementNotes, setSettlementNotes] = useState('');
  const [confirmSettleOpen, setConfirmSettleOpen] = useState(false);

  // Waive modal state
  const [waiveTarget, setWaiveTarget] = useState<AdminCommissionRecord | null>(null);
  const [waiveReason, setWaiveReason] = useState('');
  const [confirmWaiveOpen, setConfirmWaiveOpen] = useState(false);

  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [balRes, recRes, setRes] = await Promise.all([
        adminApi.getHotelBalances(),
        adminApi.listCommissions({ status: statusFilter || undefined, limit: 50 }),
        adminApi.listSettlements({ limit: 50 }),
      ]);
      setBalances(balRes);
      setRecords(recRes.records);
      setSummary(recRes.platformSummary);
      setSettlements(setRes.settlements);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const openSettle = (bal: AdminHotelBalance) => {
    setSettleTarget(bal);
    setSettleAmount(String(bal.pendingBalance));
    setSettlementRef('');
    setSettlementNotes('');
    setActionError(null);
  };

  const handleConfirmSettle = async () => {
    if (!settleTarget) return;
    const amountNum = Number(settleAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0 || settlementRef.trim().length < 2) {
      setActionError(t('states.genericError'));
      setConfirmSettleOpen(false);
      return;
    }

    setBusy(true);
    setActionError(null);
    try {
      await adminApi.settleHotelCommissions(settleTarget.hotelId, {
        amount: amountNum,
        settlementRef: settlementRef.trim(),
        notes: settlementNotes.trim() || undefined,
      });
      setConfirmSettleOpen(false);
      setSettleTarget(null);
      await loadData();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : t('states.genericError'));
      setConfirmSettleOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmWaive = async () => {
    if (!waiveTarget || waiveReason.trim().length < 3) {
      setActionError(t('states.genericError'));
      setConfirmWaiveOpen(false);
      return;
    }

    setBusy(true);
    setActionError(null);
    try {
      await adminApi.waiveCommission(waiveTarget.id, waiveReason.trim());
      setConfirmWaiveOpen(false);
      setWaiveTarget(null);
      setWaiveReason('');
      await loadData();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : t('states.genericError'));
      setConfirmWaiveOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">{t('adminPortal.commissionsTitle')}</h1>
        <p className="mt-1 text-sm text-zinc-600">{t('adminPortal.commissionsSubtitle')}</p>
      </div>

      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium uppercase text-zinc-500">
              {t('hotelPortal.commissionPending')}
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-700">
              {summary.pendingBalance} {summary.currency}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium uppercase text-zinc-500">
              {t('hotelPortal.commissionPaid')}
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {summary.paidTotal} {summary.currency}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium uppercase text-zinc-500">
              {t('hotelPortal.commissionWaived')}
            </p>
            <p className="mt-1 text-2xl font-bold text-zinc-700">
              {summary.waivedTotal} {summary.currency}
            </p>
          </div>
        </div>
      )}

      {actionError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {settleTarget && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-zinc-900">
              {t('adminPortal.settleTitle')} — {settleTarget.hotelName}
            </h2>
            <Button size="sm" variant="secondary" onClick={() => setSettleTarget(null)}>
              {t('actions.cancel')}
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label={t('adminPortal.settleAmount')}
              type="number"
              min={1}
              value={settleAmount}
              onChange={(e) => setSettleAmount(e.target.value)}
            />
            <Input
              label={t('adminPortal.settlementRef')}
              value={settlementRef}
              onChange={(e) => setSettlementRef(e.target.value)}
              placeholder="SETTLE-2026-001"
            />
            <Input
              label={t('adminPortal.settlementNotes')}
              value={settlementNotes}
              onChange={(e) => setSettlementNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end">
            <Button onClick={() => setConfirmSettleOpen(true)}>
              {t('adminPortal.settleBtn')}
            </Button>
          </div>
        </div>
      )}

      {waiveTarget && (
        <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-zinc-900">
              {t('adminPortal.waiveTitle')} — #{waiveTarget.id}
            </h2>
            <Button size="sm" variant="secondary" onClick={() => setWaiveTarget(null)}>
              {t('actions.cancel')}
            </Button>
          </div>
          <Input
            label={t('adminPortal.waiveReason')}
            value={waiveReason}
            onChange={(e) => setWaiveReason(e.target.value)}
          />
          <div className="flex justify-end">
            <Button variant="danger" onClick={() => setConfirmWaiveOpen(true)}>
              {t('adminPortal.waiveBtn')}
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3">
        {(['balances', 'records', 'settlements'] as ActiveTab[]).map((key) => (
          <Button
            key={key}
            size="sm"
            variant={tab === key ? 'primary' : 'secondary'}
            onClick={() => setTab(key)}
          >
            {key === 'balances'
              ? t('adminPortal.tabBalances')
              : key === 'records'
                ? t('adminPortal.tabRecords')
                : t('adminPortal.tabSettlements')}
          </Button>
        ))}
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
      ) : tab === 'balances' ? (
        balances.length === 0 ? (
          <EmptyState title={t('states.empty')} />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t('hotelPortal.hotelLabel')}</th>
                  <th className="px-4 py-3">{t('hotelPortal.commissionPending')}</th>
                  <th className="px-4 py-3">{t('hotelPortal.commissionPaid')}</th>
                  <th className="px-4 py-3">{t('hotelPortal.commissionWaived')}</th>
                  <th className="px-4 py-3 text-right">{t('actions.confirm')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {balances.map((b) => (
                  <tr key={b.hotelId}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-zinc-900">{b.hotelName}</p>
                      <p className="text-xs text-zinc-500">{b.city}</p>
                    </td>
                    <td className="px-4 py-3 font-semibold text-amber-700">
                      {b.pendingBalance} ETB ({b.pendingCount})
                    </td>
                    <td className="px-4 py-3 text-emerald-700">
                      {b.paidTotal} ETB ({b.paidCount})
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {b.waivedTotal} ETB ({b.waivedCount})
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        disabled={b.pendingBalance <= 0}
                        onClick={() => openSettle(b)}
                      >
                        {t('adminPortal.settleBtn')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : tab === 'records' ? (
        <div className="space-y-4">
          <div className="w-48">
            <Select
              label={t('booking.statusLabel')}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as FeeSettlementStatus | '')}
              options={[
                { value: '', label: t('adminPortal.allStatuses') },
                { value: 'PENDING', label: 'PENDING' },
                { value: 'PAID', label: 'PAID' },
                { value: 'WAIVED', label: 'WAIVED' },
              ]}
            />
          </div>
          {records.length === 0 ? (
            <EmptyState title={t('states.empty')} />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
              <table className="min-w-full divide-y divide-zinc-200 text-sm">
                <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase text-zinc-500">
                  <tr>
                    <th className="px-4 py-3">{t('hotelPortal.hotelLabel')}</th>
                    <th className="px-4 py-3">{t('booking.bookingRefLabel')}</th>
                    <th className="px-4 py-3">{t('booking.statusLabel')}</th>
                    <th className="px-4 py-3">Fee</th>
                    <th className="px-4 py-3 text-right">{t('actions.confirm')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {records.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-medium text-zinc-900">
                        {r.hotel?.name ?? `#${r.hotelId}`}
                      </td>
                      <td className="px-4 py-3 text-zinc-700">
                        {r.reservation?.bookingRef ?? `#${r.reservationId}`}
                      </td>
                      <td className="px-4 py-3 font-medium text-zinc-700">{r.status}</td>
                      <td className="px-4 py-3 font-semibold text-zinc-900">
                        {r.feeAmount} {r.currency}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.status === 'PENDING' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setWaiveTarget(r);
                              setWaiveReason('');
                            }}
                          >
                            {t('adminPortal.waiveBtn')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : settlements.length === 0 ? (
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase text-zinc-500">
              <tr>
                <th className="px-4 py-3">{t('hotelPortal.hotelLabel')}</th>
                <th className="px-4 py-3">{t('adminPortal.settlementRef')}</th>
                <th className="px-4 py-3">{t('booking.statusLabel')}</th>
                <th className="px-4 py-3">Fee</th>
                <th className="px-4 py-3">{t('hotelPortal.dateLabel')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {settlements.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-medium text-zinc-900">
                    {s.hotel?.name ?? `#${s.hotelId}`}
                  </td>
                  <td className="px-4 py-3 text-zinc-700">{s.settlementRef ?? '—'}</td>
                  <td className="px-4 py-3 text-zinc-700">{s.status}</td>
                  <td className="px-4 py-3 font-semibold text-zinc-900">
                    {s.feeAmount} {s.currency}
                  </td>
                  <td className="px-4 py-3 text-xs text-zinc-600">
                    {s.settledAt ? s.settledAt.slice(0, 10) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={confirmSettleOpen}
        title={t('adminPortal.settleTitle')}
        description={t('adminPortal.settleConfirmDesc')}
        confirmLabel={t('actions.confirm')}
        cancelLabel={t('actions.cancel')}
        isLoading={busy}
        onConfirm={() => void handleConfirmSettle()}
        onCancel={() => setConfirmSettleOpen(false)}
      />

      <ConfirmDialog
        open={confirmWaiveOpen}
        title={t('adminPortal.waiveTitle')}
        description={t('adminPortal.waiveConfirmDesc')}
        confirmLabel={t('actions.confirm')}
        cancelLabel={t('actions.cancel')}
        variant="danger"
        isLoading={busy}
        onConfirm={() => void handleConfirmWaive()}
        onCancel={() => setConfirmWaiveOpen(false)}
      />
    </div>
  );
}
