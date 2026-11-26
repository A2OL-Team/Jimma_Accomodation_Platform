'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from '@/i18n/LocaleContext';
import { adminApi } from '@/services/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type { Hotel } from '@/types/hotel';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';

export default function AdminHotelsPage() {
  const { t } = useLocale();
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);

  // Create hotel form
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [city, setCity] = useState('Jimma');
  const [subCity, setSubCity] = useState('');
  const [woreda, setWoreda] = useState('');
  const [starRating, setStarRating] = useState('3');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Confirmation dialog state
  const [confirmAction, setConfirmAction] = useState<
    | { type: 'approval'; hotel: Hotel; nextValue: boolean }
    | { type: 'active'; hotel: Hotel; nextValue: boolean }
    | null
  >(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadHotels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await adminApi.listHotels();
      setHotels(list);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadHotels();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadHotels]);

  const filteredHotels = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return hotels;
    return hotels.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.city.toLowerCase().includes(q) ||
        h.slug.toLowerCase().includes(q)
    );
  }, [hotels, search]);

  const handleCreateHotel = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (name.trim().length < 2 || !/^[a-z0-9-]+$/.test(slug.trim()) || city.trim().length < 2) {
      setFormError(t('states.genericError'));
      return;
    }

    setSaving(true);
    try {
      await adminApi.createHotel({
        name: name.trim(),
        slug: slug.trim(),
        city: city.trim(),
        subCity: subCity.trim() || undefined,
        woreda: woreda.trim() || undefined,
        starRating: starRating ? Number(starRating) : undefined,
        contactPhone: contactPhone.trim() || undefined,
        contactEmail: contactEmail.trim() || undefined,
      });
      setShowForm(false);
      setName('');
      setSlug('');
      setSubCity('');
      setWoreda('');
      setContactPhone('');
      setContactEmail('');
      await loadHotels();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : t('states.genericError'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async () => {
    if (!confirmAction) return;
    setActionBusy(true);
    setActionError(null);
    try {
      if (confirmAction.type === 'approval') {
        await adminApi.setHotelApproval(confirmAction.hotel.id, confirmAction.nextValue);
      } else {
        await adminApi.setHotelActive(confirmAction.hotel.id, confirmAction.nextValue);
      }
      setConfirmAction(null);
      await loadHotels();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : t('states.genericError'));
      setConfirmAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">{t('adminPortal.hotelsTitle')}</h1>
          <p className="mt-1 text-sm text-zinc-600">{t('adminPortal.hotelsSubtitle')}</p>
        </div>
        <Button onClick={() => setShowForm((v) => !v)}>
          {showForm ? t('actions.cancel') : t('adminPortal.addHotelBtn')}
        </Button>
      </div>

      {actionError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {showForm && (
        <form
          noValidate
          onSubmit={(e) => void handleCreateHotel(e)}
          className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label={t('adminPortal.hotelName')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              label={t('adminPortal.hotelSlug')}
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              placeholder="jimma-grand-hotel"
              required
            />
            <Input
              label={t('adminPortal.hotelCity')}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              required
            />
            <Input
              label={t('adminPortal.hotelStars')}
              type="number"
              min={1}
              max={5}
              value={starRating}
              onChange={(e) => setStarRating(e.target.value)}
            />
            <Input
              label={t('adminPortal.hotelSubCity')}
              value={subCity}
              onChange={(e) => setSubCity(e.target.value)}
            />
            <Input
              label={t('adminPortal.hotelWoreda')}
              value={woreda}
              onChange={(e) => setWoreda(e.target.value)}
            />
            <Input
              label={t('adminPortal.hotelPhone')}
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
            />
            <Input
              label={t('adminPortal.hotelEmail')}
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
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

      <div className="max-w-sm">
        <Input
          placeholder={t('hotels.filterSearchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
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
          onRetry={() => void loadHotels()}
        />
      ) : filteredHotels.length === 0 ? (
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase text-zinc-500">
              <tr>
                <th className="px-4 py-3">{t('adminPortal.hotelName')}</th>
                <th className="px-4 py-3">{t('adminPortal.hotelCity')}</th>
                <th className="px-4 py-3">{t('booking.statusLabel')}</th>
                <th className="px-4 py-3 text-right">{t('actions.confirm')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filteredHotels.map((hotel) => (
                <tr key={hotel.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-zinc-900">{hotel.name}</p>
                    <p className="text-xs text-zinc-500">#{hotel.id} · {hotel.slug}</p>
                  </td>
                  <td className="px-4 py-3 text-zinc-700">{hotel.city}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          hotel.isApproved
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {hotel.isApproved
                          ? t('adminPortal.approvedBadge')
                          : t('adminPortal.pendingApprovalBadge')}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          hotel.isActive
                            ? 'bg-teal-50 text-teal-800'
                            : 'bg-zinc-100 text-zinc-600'
                        }`}
                      >
                        {hotel.isActive ? t('hotelPortal.statusActive') : t('hotelPortal.statusInactive')}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant={hotel.isApproved ? 'secondary' : 'primary'}
                        onClick={() =>
                          setConfirmAction({
                            type: 'approval',
                            hotel,
                            nextValue: !hotel.isApproved,
                          })
                        }
                      >
                        {hotel.isApproved
                          ? t('adminPortal.revokeApprovalBtn')
                          : t('adminPortal.approveBtn')}
                      </Button>
                      <Button
                        size="sm"
                        variant={hotel.isActive ? 'danger' : 'secondary'}
                        onClick={() =>
                          setConfirmAction({
                            type: 'active',
                            hotel,
                            nextValue: !hotel.isActive,
                          })
                        }
                      >
                        {hotel.isActive
                          ? t('hotelPortal.deactivate')
                          : t('hotelPortal.activate')}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction?.type === 'approval'
            ? confirmAction.nextValue
              ? t('adminPortal.approveConfirmTitle')
              : t('adminPortal.revokeConfirmTitle')
            : t('adminPortal.toggleActiveConfirmTitle')
        }
        description={
          confirmAction?.type === 'approval'
            ? confirmAction.nextValue
              ? t('adminPortal.approveConfirmDesc')
              : t('adminPortal.revokeConfirmDesc')
            : t('adminPortal.toggleActiveConfirmDesc')
        }
        confirmLabel={t('actions.confirm')}
        cancelLabel={t('actions.cancel')}
        variant={
          confirmAction?.nextValue === false ? 'danger' : 'primary'
        }
        isLoading={actionBusy}
        onConfirm={() => void handleConfirm()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
