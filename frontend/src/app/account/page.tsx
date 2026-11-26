'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLocale, type TranslationKey } from '@/i18n/LocaleContext';
import { ApiClientError } from '@/lib/api-client';
import type { Locale, UserRole } from '@/types/auth';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';

function getRoleLabelKey(role: UserRole): TranslationKey {
  const map: Record<UserRole, TranslationKey> = {
    SUPER_ADMIN: 'account.roleSUPER_ADMIN',
    HOTEL_MANAGER: 'account.roleHOTEL_MANAGER',
    HOTEL_STAFF: 'account.roleHOTEL_STAFF',
    GUEST: 'account.roleGUEST',
  };
  return map[role];
}

function AccountContent() {
  const router = useRouter();
  const { user, updateProfile, changePassword } = useAuth();
  const { locale: currentLocale, setLocale, t } = useLocale();

  const [firstName, setFirstName] = useState(() => user?.firstName || '');
  const [lastName, setLastName] = useState(() => user?.lastName || '');
  const [phone, setPhone] = useState(() => user?.phone || '');
  const [preferredLocale, setPreferredLocale] = useState<Locale>(
    () => user?.locale || currentLocale
  );

  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileSubmitError, setProfileSubmitError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordSubmitError, setPasswordSubmitError] = useState<string | null>(null);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  if (!user) return null;

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;

    const errors: Record<string, string> = {};
    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedFirst) {
      errors.firstName = t('account.errFirstNameEmpty');
    }
    if (!trimmedLast) {
      errors.lastName = t('account.errLastNameEmpty');
    }
    if (trimmedPhone && trimmedPhone.length < 5) {
      errors.phone = t('account.errPhoneMin');
    }
    if (trimmedPhone.length > 32) {
      errors.phone = t('auth.errPhoneTooLong');
    }

    if (Object.keys(errors).length > 0) {
      setProfileErrors(errors);
      return;
    }

    setProfileErrors({});
    setProfileSubmitError(null);
    setProfileSuccess(false);
    setSavingProfile(true);

    try {
      await updateProfile({
        firstName: trimmedFirst,
        lastName: trimmedLast,
        phone: trimmedPhone ? trimmedPhone : null,
        locale: preferredLocale,
      });
      if (preferredLocale !== currentLocale) {
        await setLocale(preferredLocale);
      }
      setProfileSuccess(true);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setProfileSubmitError(err.message);
      } else {
        setProfileSubmitError(t('states.genericError'));
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (updatingPassword) return;

    const errors: Record<string, string> = {};
    if (!currentPassword) {
      errors.currentPassword = t('account.errCurrentPasswordRequired');
    }
    if (newPassword.length < 8) {
      errors.newPassword = t('auth.errPasswordMin');
    } else if (newPassword === currentPassword) {
      errors.newPassword = t('account.errNewPasswordSame');
    }
    if (confirmNewPassword !== newPassword) {
      errors.confirmNewPassword = t('auth.errPasswordMismatch');
    }

    if (Object.keys(errors).length > 0) {
      setPasswordErrors(errors);
      return;
    }

    setPasswordErrors({});
    setPasswordSubmitError(null);
    setUpdatingPassword(true);

    try {
      await changePassword({ currentPassword, newPassword });
      router.replace('/login?reason=password_changed');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setPasswordSubmitError(err.message);
      } else {
        setPasswordSubmitError(t('states.genericError'));
      }
    } finally {
      setUpdatingPassword(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
          {t('account.pageTitle')}
        </h1>
        <p className="mt-1.5 text-sm text-zinc-600">{t('account.pageSubtitle')}</p>
      </div>

      <div className="mt-8 space-y-8">
        {/* Profile Information */}
        <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-zinc-900">{t('account.profileTitle')}</h2>

          <dl className="mt-4 grid gap-4 rounded-xl bg-zinc-50 p-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-zinc-500">{t('account.emailLabel')}</dt>
              <dd className="font-semibold text-zinc-900">{user.email || '-'}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">{t('account.roleLabel')}</dt>
              <dd className="font-semibold text-emerald-800">{t(getRoleLabelKey(user.role))}</dd>
            </div>
            {user.hotelId !== undefined && user.hotelId !== null && (
              <div>
                <dt className="text-xs text-zinc-500">{t('account.hotelIdLabel')}</dt>
                <dd className="font-semibold text-zinc-900">#{user.hotelId}</dd>
              </div>
            )}
          </dl>

          {profileSuccess && (
            <div
              role="status"
              className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
            >
              {t('account.profileUpdated')}
            </div>
          )}

          {profileSubmitError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {profileSubmitError}
            </div>
          )}

          <form noValidate onSubmit={handleProfileSubmit} className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                name="firstName"
                label={t('account.firstName')}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                error={profileErrors.firstName}
                required
              />
              <Input
                name="lastName"
                label={t('account.lastName')}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                error={profileErrors.lastName}
                required
              />
              <Input
                type="tel"
                name="phone"
                label={t('account.phone')}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                error={profileErrors.phone}
              />
              <Select
                name="locale"
                label={t('account.localeLabel')}
                value={preferredLocale}
                onChange={(e) => setPreferredLocale(e.target.value as Locale)}
                options={[
                  { value: 'en', label: t('language.en') },
                  { value: 'am', label: t('language.am') },
                  { value: 'or', label: t('language.or') },
                ]}
              />
            </div>

            <div className="flex justify-end">
              <Button type="submit" isLoading={savingProfile} disabled={savingProfile}>
                {savingProfile ? t('account.savingProfile') : t('account.saveProfile')}
              </Button>
            </div>
          </form>
        </section>

        {/* Password Management */}
        <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-zinc-900">{t('account.passwordTitle')}</h2>
          <p className="mt-1 text-sm text-zinc-600">{t('account.passwordSubtitle')}</p>

          {passwordSubmitError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {passwordSubmitError}
            </div>
          )}

          <form noValidate onSubmit={handlePasswordSubmit} className="mt-6 space-y-4">
            <Input
              type="password"
              name="currentPassword"
              autoComplete="current-password"
              label={t('account.currentPassword')}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              error={passwordErrors.currentPassword}
              required
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                type="password"
                name="newPassword"
                autoComplete="new-password"
                label={t('account.newPassword')}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                error={passwordErrors.newPassword}
                required
              />
              <Input
                type="password"
                name="confirmNewPassword"
                autoComplete="new-password"
                label={t('account.confirmNewPassword')}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                error={passwordErrors.confirmNewPassword}
                required
              />
            </div>

            <div className="flex justify-end">
              <Button type="submit" isLoading={updatingPassword} disabled={updatingPassword}>
                {updatingPassword ? t('account.updatingPassword') : t('account.updatePasswordBtn')}
              </Button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900">
      <PublicHeader />
      <main className="flex-1">
        <ProtectedRoute>
          <AccountContent />
        </ProtectedRoute>
      </main>
      <PublicFooter />
    </div>
  );
}
