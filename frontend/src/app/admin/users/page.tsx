'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLocale } from '@/i18n/LocaleContext';
import { adminApi } from '@/services/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type { UserRole } from '@/types/auth';
import type { AdminUserItem } from '@/types/admin';
import type { Hotel } from '@/types/hotel';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';

export default function AdminUsersPage() {
  const { t } = useLocale();
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [activeFilter, setActiveFilter] = useState<'true' | 'false' | ''>('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [hotelId, setHotelId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmUser, setConfirmUser] = useState<AdminUserItem | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, hotelsRes] = await Promise.all([
        adminApi.listUsers({
          role: roleFilter || undefined,
          isActive: activeFilter || undefined,
          page,
          limit: 20,
        }),
        adminApi.listHotels(),
      ]);
      setUsers(usersRes.users);
      setTotalPages(Math.max(1, usersRes.totalPages));
      setHotels(hotelsRes);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [activeFilter, page, roleFilter, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const handleCreateManager = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!email.includes('@') || password.length < 8 || !hotelId) {
      setFormError(t('auth.errPasswordMin'));
      return;
    }

    setSaving(true);
    try {
      await adminApi.createHotelManager({
        email: email.trim(),
        password,
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        phone: phone.trim() || undefined,
        hotelId: Number(hotelId),
      });
      setShowCreateForm(false);
      setEmail('');
      setPassword('');
      setFirstName('');
      setLastName('');
      setPhone('');
      setHotelId('');
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async () => {
    if (!confirmUser) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await adminApi.setUserActive(confirmUser.id, !confirmUser.isActive);
      setConfirmUser(null);
      await loadData();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : t('states.genericError'));
      setConfirmUser(null);
    } finally {
      setActionBusy(false);
    }
  };

  const hotelNameById = new Map(hotels.map((h) => [h.id, h.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">{t('adminPortal.usersTitle')}</h1>
          <p className="mt-1 text-sm text-zinc-600">{t('adminPortal.usersSubtitle')}</p>
        </div>
        <Button onClick={() => setShowCreateForm((v) => !v)}>
          {showCreateForm ? t('actions.cancel') : t('adminPortal.createManagerBtn')}
        </Button>
      </div>

      {actionError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {showCreateForm && (
        <form
          noValidate
          onSubmit={(e) => void handleCreateManager(e)}
          className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              label={t('auth.email')}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label={t('auth.password')}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Select
              label={t('adminPortal.assignedHotel')}
              value={hotelId}
              onChange={(e) => setHotelId(e.target.value)}
              options={[
                { value: '', label: t('adminPortal.selectHotel') },
                ...hotels.map((h) => ({ value: String(h.id), label: `${h.name} (#${h.id})` })),
              ]}
            />
            <Input
              label={t('auth.firstName')}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
            <Input
              label={t('auth.lastName')}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
            <Input
              label={t('auth.phone')}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          {formError && (
            <p role="alert" className="text-sm text-red-600">
              {formError}
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" isLoading={saving}>
              {t('actions.save')}
            </Button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-3">
        <div className="w-48">
          <Select
            label={t('account.roleLabel')}
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value as UserRole | '');
              setPage(1);
            }}
            options={[
              { value: '', label: t('adminPortal.allRoles') },
              { value: 'SUPER_ADMIN', label: t('account.roleSUPER_ADMIN') },
              { value: 'HOTEL_MANAGER', label: t('account.roleHOTEL_MANAGER') },
              { value: 'HOTEL_STAFF', label: t('account.roleHOTEL_STAFF') },
              { value: 'GUEST', label: t('account.roleGUEST') },
            ]}
          />
        </div>
        <div className="w-48">
          <Select
            label={t('booking.statusLabel')}
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value as 'true' | 'false' | '');
              setPage(1);
            }}
            options={[
              { value: '', label: t('adminPortal.allStatuses') },
              { value: 'true', label: t('hotelPortal.statusActive') },
              { value: 'false', label: t('hotelPortal.statusInactive') },
            ]}
          />
        </div>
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
      ) : users.length === 0 ? (
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t('auth.email')}</th>
                  <th className="px-4 py-3">{t('account.roleLabel')}</th>
                  <th className="px-4 py-3">{t('adminPortal.assignedHotel')}</th>
                  <th className="px-4 py-3">{t('booking.statusLabel')}</th>
                  <th className="px-4 py-3 text-right">{t('actions.confirm')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-zinc-900">{u.email ?? `#${u.id}`}</p>
                      <p className="text-xs text-zinc-500">
                        {[u.firstName, u.lastName].filter(Boolean).join(' ') || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-zinc-700">{u.role}</td>
                    <td className="px-4 py-3 text-zinc-700">
                      {u.hotelId ? hotelNameById.get(u.hotelId) ?? `#${u.hotelId}` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          u.isActive ? 'bg-teal-50 text-teal-800' : 'bg-zinc-100 text-zinc-600'
                        }`}
                      >
                        {u.isActive ? t('hotelPortal.statusActive') : t('hotelPortal.statusInactive')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant={u.isActive ? 'danger' : 'secondary'}
                        onClick={() => setConfirmUser(u)}
                      >
                        {u.isActive ? t('hotelPortal.deactivate') : t('hotelPortal.activate')}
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

      <ConfirmDialog
        open={confirmUser !== null}
        title={t('adminPortal.toggleUserConfirmTitle')}
        description={t('adminPortal.toggleUserConfirmDesc')}
        confirmLabel={t('actions.confirm')}
        cancelLabel={t('actions.cancel')}
        variant={confirmUser?.isActive ? 'danger' : 'primary'}
        isLoading={actionBusy}
        onConfirm={() => void handleToggleActive()}
        onCancel={() => setConfirmUser(null)}
      />
    </div>
  );
}
