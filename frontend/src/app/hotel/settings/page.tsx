'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { isHotelManager } from '@/lib/permissions';
import { hotelApi } from '@/services/hotel-api';
import type { Locale } from '@/types/auth';
import type { Hotel, HotelPaymentAccount, HotelPaymentProvider } from '@/types/hotel';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';

const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB

export default function HotelSettingsPage() {
  const { user, hotelId } = useAuth();
  const { t } = useLocale();
  const isManager = isHotelManager(user);

  const [hotel, setHotel] = useState<Hotel | null>(null);
  const [accounts, setAccounts] = useState<HotelPaymentAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [selectedImageName, setSelectedImageName] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);

  // Profile fields
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [subCity, setSubCity] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');

  // Translation fields
  const [transLocale, setTransLocale] = useState<Locale>('en');
  const [transName, setTransName] = useState('');
  const [transDesc, setTransDesc] = useState('');
  const [transAddress, setTransAddress] = useState('');
  const [transAmenities, setTransAmenities] = useState('');

  // Payment account form
  const [provider, setProvider] = useState<HotelPaymentProvider>('TELEBIRR');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [paymentAccountError, setPaymentAccountError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!hotelId || !isManager) return;
    setLoading(true);
    setError(null);
    try {
      const [h, accs] = await Promise.all([
        hotelApi.getHotelProfile(hotelId),
        hotelApi.listPaymentAccounts(hotelId),
      ]);
      setHotel(h);
      setAccounts(accs);
      setName(h.name);
      setCity(h.city);
      setSubCity(h.subCity || '');
      setContactPhone(h.contactPhone || '');
      setContactEmail(h.contactEmail || '');

      const enTr = h.translations?.find((tr) => tr.locale === 'en');
      if (enTr) {
        setTransName(enTr.name);
        setTransDesc(enTr.description || '');
        setTransAddress(enTr.addressText || '');
        setTransAmenities(enTr.amenities || '');
      }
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

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hotelId) return;
    setStatusMsg(null);
    try {
      await hotelApi.updateHotelProfile(hotelId, {
        name: name.trim(),
        city: city.trim(),
        subCity: subCity.trim() || undefined,
        contactPhone: contactPhone.trim() || undefined,
        contactEmail: contactEmail.trim() || undefined,
      });
      setStatusMsg(t('account.profileUpdated'));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    }
  };

  const handleSaveTranslation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hotelId || !transName.trim()) return;
    setStatusMsg(null);
    const amenitiesList = transAmenities
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await hotelApi.upsertTranslation(hotelId, {
        locale: transLocale,
        name: transName.trim(),
        description: transDesc.trim() || undefined,
        addressText: transAddress.trim() || undefined,
        amenities: amenitiesList.length > 0 ? amenitiesList : undefined,
      });
      setStatusMsg(t('account.profileUpdated'));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setImageUploadError(null);
    if (!hotelId || !file) {
      setSelectedImageName(null);
      return;
    }

    setSelectedImageName(file.name);

    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setImageUploadError(t('hotelPortal.errImageType'));
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setImageUploadError(t('hotelPortal.errImageSize'));
      return;
    }

    setUploadingImage(true);
    try {
      await hotelApi.uploadHotelImage(hotelId, file);
      await loadData();
    } catch (err) {
      setImageUploadError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentAccountError(null);
    if (!hotelId) return;

    const trimmedName = accountName.trim();
    const trimmedNumber = accountNumber.trim();
    const trimmedBank = bankName.trim();

    if (trimmedName.length < 2 || trimmedNumber.length < 2) {
      setPaymentAccountError(t('hotelPortal.errAccountDetails'));
      return;
    }

    if (provider === 'BANK_TRANSFER' && !trimmedBank) {
      setPaymentAccountError(t('hotelPortal.errBankNameRequired'));
      return;
    }

    try {
      await hotelApi.createPaymentAccount(hotelId, {
        provider,
        accountName: trimmedName,
        accountNumber: trimmedNumber,
        bankName: provider === 'BANK_TRANSFER' ? trimmedBank : undefined,
        isActive: true,
      });
      setAccountName('');
      setAccountNumber('');
      setBankName('');
      await loadData();
    } catch (err) {
      setPaymentAccountError(err instanceof Error ? err.message : t('states.genericError'));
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
    <div className="max-w-4xl space-y-8">
      <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
        {t('hotelPortal.navSettings')}
      </h1>

      {statusMsg && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {statusMsg}
        </div>
      )}

      {loading ? (
        <LoadingSpinner label={t('states.loading')} />
      ) : error ? (
        <ErrorState
          title={t('states.errorTitle')}
          message={error}
          retryLabel={t('actions.retry')}
          onRetry={() => void loadData()}
        />
      ) : (
        <>
          {/* Profile */}
          <form onSubmit={handleSaveProfile} className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-zinc-900">{t('hotelPortal.profileSection')}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input name="name" label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
              <Input name="city" label={t('hotels.filterCity')} value={city} onChange={(e) => setCity(e.target.value)} required />
              <Input name="subCity" label="Sub-City" value={subCity} onChange={(e) => setSubCity(e.target.value)} />
              <Input name="contactPhone" label={t('booking.phone')} value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
              <Input name="contactEmail" type="email" label={t('booking.email')} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
            </div>
            <Button type="submit">{t('actions.save')}</Button>
          </form>

          {/* Translations */}
          <form onSubmit={handleSaveTranslation} className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-zinc-900">{t('hotelPortal.translationsSection')}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                name="transLocale"
                label={t('language.label')}
                value={transLocale}
                onChange={(e) => {
                  const next = e.target.value as Locale;
                  setTransLocale(next);
                  const found = hotel?.translations?.find((tr) => tr.locale === next);
                  setTransName(found?.name || '');
                  setTransDesc(found?.description || '');
                  setTransAddress(found?.addressText || '');
                  setTransAmenities(found?.amenities || '');
                }}
                options={[
                  { value: 'en', label: t('language.en') },
                  { value: 'am', label: t('language.am') },
                  { value: 'or', label: t('language.or') },
                ]}
              />
              <Input name="transName" label="Localized Name" value={transName} onChange={(e) => setTransName(e.target.value)} required />
              <Input name="transAddress" label="Address" value={transAddress} onChange={(e) => setTransAddress(e.target.value)} />
              <Input name="transAmenities" label="Amenities (comma-separated)" value={transAmenities} onChange={(e) => setTransAmenities(e.target.value)} />
            </div>
            <Input name="transDesc" label="Description" value={transDesc} onChange={(e) => setTransDesc(e.target.value)} />
            <Button type="submit">{t('actions.save')}</Button>
          </form>

          {/* Images */}
          <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-zinc-900">{t('hotelPortal.imagesSection')}</h2>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-zinc-800">
                {t('hotelPortal.uploadImageLabel')}
              </span>
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-300 bg-white px-3 py-2 focus-within:ring-2 focus-within:ring-emerald-600">
                <label
                  htmlFor="hotel-image-upload"
                  className={`inline-flex cursor-pointer items-center rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 ${uploadingImage ? 'pointer-events-none opacity-60' : ''
                    }`}
                >
                  {uploadingImage ? t('hotelPortal.uploadingImage') : t('hotelPortal.chooseImageBtn')}
                </label>
                <span className="min-w-0 flex-1 truncate text-sm text-zinc-600">
                  {selectedImageName || t('hotelPortal.noImageSelected')}
                </span>
                <input
                  id="hotel-image-upload"
                  name="image"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={handleUploadImage}
                  disabled={uploadingImage}
                  className="sr-only"
                />
              </div>
              {imageUploadError ? (
                <p role="alert" className="text-xs text-red-600">
                  {imageUploadError}
                </p>
              ) : (
                <p className="text-xs text-zinc-500">{t('hotelPortal.imageUploadHint')}</p>
              )}
            </div>
            {hotel?.images && hotel.images.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-3">
                {hotel.images.map((img) => (
                  <div key={img.id} className="rounded-xl border border-zinc-200 p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt={img.altText || hotel.name} className="h-28 w-full rounded object-cover" />
                    <div className="mt-2 flex justify-between text-xs">
                      <Button size="sm" variant="ghost" onClick={() => hotelId && void hotelApi.setCoverImage(hotelId, img.id).then(loadData)}>
                        {img.isCover ? '★ Cover' : 'Set Cover'}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => hotelId && void hotelApi.deleteHotelImage(hotelId, img.id).then(loadData)}>
                        {t('hotelPortal.removeBlock')}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Payment Accounts */}
          <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-zinc-900">{t('hotelPortal.paymentAccountsSection')}</h2>
            {paymentAccountError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {paymentAccountError}
              </p>
            )}
            <form onSubmit={handleCreateAccount} className="grid gap-3 sm:grid-cols-4">
              <Select
                name="provider"
                label={t('hotelPortal.providerLabel')}
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as HotelPaymentProvider;
                  setProvider(next);
                  setPaymentAccountError(null);
                  if (next !== 'BANK_TRANSFER') setBankName('');
                }}
                options={[
                  { value: 'TELEBIRR', label: t('payment.methodTelebirr') },
                  { value: 'CBE_BIRR', label: t('payment.methodCbeBirr') },
                  { value: 'BANK_TRANSFER', label: t('payment.methodBankTransfer') },
                  { value: 'CASH', label: t('payment.methodCash') },
                ]}
              />
              <Input
                name="accountName"
                label={t('hotelPortal.accountName')}
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                required
              />
              <Input
                name="accountNumber"
                label={
                  provider === 'TELEBIRR'
                    ? t('hotelPortal.telebirrNumberField')
                    : provider === 'CBE_BIRR'
                      ? t('hotelPortal.cbeBirrAccountField')
                      : provider === 'BANK_TRANSFER'
                        ? t('hotelPortal.bankAccountField')
                        : t('hotelPortal.accountNumber')
                }
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                required
              />
              {provider === 'BANK_TRANSFER' && (
                <Input
                  name="bankName"
                  label={t('hotelPortal.bankName')}
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  required
                />
              )}
              <div className="sm:col-span-4">
                <Button type="submit">{t('hotelPortal.addPaymentAccount')}</Button>
              </div>
            </form>

            {accounts.length === 0 ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                {t('hotelPortal.noPaymentAccounts')}
              </p>
            ) : (
              <div className="space-y-2">
                {accounts.map((acc) => (
                  <div key={acc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 px-4 py-3 text-sm">
                    <div>
                      <span className="font-semibold">
                        {acc.provider === 'TELEBIRR'
                          ? t('payment.methodTelebirr')
                          : acc.provider === 'CBE_BIRR'
                            ? t('payment.methodCbeBirr')
                            : acc.provider === 'BANK_TRANSFER'
                              ? t('payment.methodBankTransfer')
                              : t('payment.methodCash')}
                      </span>{' '}
                      • {acc.accountName} (<span className="font-mono">{acc.accountNumber}</span>)
                      {acc.bankName ? ` — ${acc.bankName}` : ''}
                    </div>
                    <Button
                      size="sm"
                      variant={acc.isActive ? 'secondary' : 'primary'}
                      onClick={() =>
                        hotelId &&
                        void hotelApi
                          .updatePaymentAccount(hotelId, acc.id, { isActive: !acc.isActive })
                          .then(loadData)
                      }
                    >
                      {acc.isActive ? t('hotelPortal.deactivate') : t('hotelPortal.activate')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
