'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { isHotelManager } from '@/lib/permissions';
import { hotelApi } from '@/services/hotel-api';
import type { StaffPermission } from '@/types/auth';
import type { StaffMember } from '@/types/portal';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

const ALL_PERMISSIONS: StaffPermission[] = [
  'RECORD_RESERVATION',
  'UPDATE_AVAILABILITY',
  'VIEW_RESERVATIONS',
  'MANAGE_CHECKIN',
  'VIEW_PAYMENTS',
  'MANAGE_PAYMENTS',
];

export default function HotelStaffPage() {
  const { user, hotelId } = useAuth();
  const { t } = useLocale();
  const isManager = isHotelManager(user);

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [newPermissions, setNewPermissions] = useState<StaffPermission[]>(['VIEW_RESERVATIONS']);

  const [editingPerms, setEditingPerms] = useState<Record<number, StaffPermission[]>>({});

  const loadStaff = useCallback(async () => {
    if (!hotelId || !isManager) return;
    setLoading(true);
    setError(null);
    try {
      const data = await hotelApi.listStaff(hotelId);
      setStaff(data);
      const map: Record<number, StaffPermission[]> = {};
      for (const s of data) {
        map[s.id] = s.permissions || [];
      }
      setEditingPerms(map);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [hotelId, isManager, t]);

  useEffect(() => {
    if (!hotelId || !isManager) return;
    const id = setTimeout(() => {
      void loadStaff();
    }, 0);
    return () => clearTimeout(id);
  }, [hotelId, isManager, loadStaff]);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hotelId || !email.trim() || password.length < 8) return;
    setActionError(null);
    try {
      await hotelApi.createStaff(hotelId, {
        email: email.trim(),
        password,
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        permissions: newPermissions,
      });
      setEmail('');
      setPassword('');
      setFirstName('');
      setLastName('');
      await loadStaff();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    }
  };

  const toggleStaffPermission = (staffId: number, perm: StaffPermission) => {
    setEditingPerms((prev) => {
      const current = prev[staffId] || [];
      const next = current.includes(perm) ? current.filter((p) => p !== perm) : [...current, perm];
      return { ...prev, [staffId]: next };
    });
  };

  const handleSavePermissions = async (staffId: number) => {
    if (!hotelId) return;
    setActionError(null);
    try {
      await hotelApi.updateStaffPermissions(hotelId, staffId, editingPerms[staffId] || []);
      await loadStaff();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    }
  };

  const handleToggleActive = async (member: StaffMember) => {
    if (!hotelId) return;
    setActionError(null);
    try {
      await hotelApi.setStaffActive(hotelId, member.id, !member.isActive);
      await loadStaff();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    }
  };

  if (!isManager) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        {t('hotelPortal.accessDeniedHint')}
      </div>
    );
  }

  return (
    <div className="max-w-5xl space-y-8">
      <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
        {t('hotelPortal.staffTitle')}
      </h1>

      {actionError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {/* Create Staff */}
      <form
        onSubmit={handleCreateStaff}
        className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm"
      >
        <h2 className="text-base font-semibold text-zinc-900">{t('hotelPortal.addStaffBtn')}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            type="email"
            name="staffEmail"
            label={t('auth.email')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            type="password"
            name="staffPassword"
            label={t('auth.password')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <Input
            name="staffFirstName"
            label={t('auth.firstName')}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
          />
          <Input
            name="staffLastName"
            label={t('auth.lastName')}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-3">
          {ALL_PERMISSIONS.map((perm) => (
            <label key={perm} className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700">
              <input
                type="checkbox"
                checked={newPermissions.includes(perm)}
                onChange={() =>
                  setNewPermissions((prev) =>
                    prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
                  )
                }
              />
              {perm}
            </label>
          ))}
        </div>

        <Button type="submit">{t('hotelPortal.addStaffBtn')}</Button>
      </form>

      {loading ? (
        <LoadingSpinner label={t('states.loading')} />
      ) : error ? (
        <ErrorState
          title={t('states.errorTitle')}
          message={error}
          retryLabel={t('actions.retry')}
          onRetry={() => void loadStaff()}
        />
      ) : staff.length === 0 ? (
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="space-y-4">
          {staff.map((member) => (
            <div key={member.id} className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-zinc-900">
                    {member.firstName || ''} {member.lastName || ''} ({member.email})
                  </p>
                  <p className="text-xs text-zinc-500">
                    {member.isActive ? 'Active' : 'Inactive'}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={member.isActive ? 'danger' : 'primary'}
                  onClick={() => void handleToggleActive(member)}
                >
                  {member.isActive ? t('hotelPortal.deactivate') : t('hotelPortal.activate')}
                </Button>
              </div>

              <div className="mt-4 border-t border-zinc-100 pt-4">
                <p className="mb-2 text-xs font-semibold text-zinc-600">
                  {t('hotelPortal.permissionsLabel')}
                </p>
                <div className="flex flex-wrap gap-3">
                  {ALL_PERMISSIONS.map((perm) => (
                    <label key={perm} className="inline-flex items-center gap-1.5 text-xs text-zinc-700">
                      <input
                        type="checkbox"
                        checked={(editingPerms[member.id] || []).includes(perm)}
                        onChange={() => toggleStaffPermission(member.id, perm)}
                      />
                      {perm}
                    </label>
                  ))}
                </div>
                <div className="mt-3">
                  <Button size="sm" variant="secondary" onClick={() => void handleSavePermissions(member.id)}>
                    {t('hotelPortal.savePermissions')}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
