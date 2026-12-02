'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLocale, type TranslationKey } from '@/i18n/LocaleContext';
import { ApiClientError } from '@/lib/api-client';
import { notificationApi } from '@/services/notification-api';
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
  const { user, updateProfile, changePassword, refreshSession } = useAuth();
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

  const [smsEnabled, setSmsEnabled] = useState<boolean>(
    () => Boolean(user?.smsNotificationsEnabled)
  );
  const [smsConsentAccepted, setSmsConsentAccepted] = useState<boolean>(
    () => Boolean(user?.smsConsentAt)
  );
  const [notificationLocale, setNotificationLocale] = useState<Locale>(
    () => user?.notificationLocale || 'en'
  );
  const [savingNotifications, setSavingNotifications] = useState(false);
  const [withdrawingConsent, setWithdrawingConsent] = useState(false);
  const [notificationPrefError, setNotificationPrefError] = useState<string | null>(null);
  const [notificationPrefSuccess, setNotificationPrefSuccess] = useState<string | null>(null);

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

  const handleNotificationPrefSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingNotifications || withdrawingConsent) return;

    setNotificationPrefError(null);
    setNotificationPrefSuccess(null);

    if (smsEnabled && !user.phone) {
      setNotificationPrefError(t('notifications.errPhoneRequiredForSms'));
      return;
    }

    if (smsEnabled && !smsConsentAccepted) {
      setNotificationPrefError(t('notifications.errConsentRequired'));
      return;
    }

    setSavingNotifications(true);
    try {
      const updated = await notificationApi.updateSmsPreference({
        smsNotificationsEnabled: smsEnabled,
        consentAccepted: smsEnabled ? smsConsentAccepted : undefined,
        notificationLocale,
      });
      setSmsEnabled(updated.smsNotificationsEnabled);
      setSmsConsentAccepted(Boolean(updated.smsConsentAt));
      setNotificationLocale(updated.notificationLocale);
      await refreshSession();
      setNotificationPrefSuccess(t('notifications.prefUpdated'));
    } catch (err) {
      if (err instanceof ApiClientError) {
        setNotificationPrefError(err.message);
      } else {
        setNotificationPrefError(t('states.genericError'));
      }
    } finally {
      setSavingNotifications(false);
    }
  };

  const handleWithdrawSmsConsent = async () => {
    if (savingNotifications || withdrawingConsent) return;

    setNotificationPrefError(null);
    setNotificationPrefSuccess(null);
    setWithdrawingConsent(true);
    try {
      const updated = await notificationApi.updateSmsPreference({
        smsNotificationsEnabled: false,
        withdrawConsent: true,
      });
      setSmsEnabled(updated.smsNotificationsEnabled);
      setSmsConsentAccepted(false);
      await refreshSession();
      setNotificationPrefSuccess(t('notifications.consentWithdrawn'));
    } catch (err) {
      if (err instanceof ApiClientError) {
        setNotificationPrefError(err.message);
      } else {
        setNotificationPrefError(t('states.genericError'));
      }
    } finally {
      setWithdrawingConsent(false);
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

        <section
          id="notifications"
          className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-lg font-semibold text-zinc-900">
            {t('notifications.preferencesTitle')}
          </h2>
          <p className="mt-1 text-sm text-zinc-600">
            {t('notifications.preferencesSubtitle')}
          </p>

          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-emerald-950">
                  {t('notifications.inAppTitle')}
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  {t('notifications.inAppDesc')}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white">
                {t('notifications.alwaysEnabled')}
              </span>
            </div>
          </div>

          {notificationPrefSuccess && (
            <div
              role="status"
              className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
            >
              {notificationPrefSuccess}
            </div>
          )}

          {notificationPrefError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {notificationPrefError}
            </div>
          )}

          <form onSubmit={handleNotificationPrefSubmit} className="mt-5 space-y-4">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
              <Select
                name="notificationLocale"
                label={t('notifications.languageLabel')}
                value={notificationLocale}
                onChange={(e) => setNotificationLocale(e.target.value as Locale)}
                options={[
                  { value: 'en', label: t('language.en') },
                  { value: 'am', label: t('language.am') },
                  { value: 'or', label: t('language.or') },
                ]}
              />
              <p className="mt-1.5 text-xs text-zinc-600">{t('notifications.languageDesc')}</p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-zinc-700">
                  {t('notifications.registeredPhoneLabel')}:
                </span>
                <span className="font-mono font-semibold text-zinc-900">
                  {user.phone || t('notifications.noPhoneSet')}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-zinc-700">
                  {t('notifications.smsStatusLabel')}:
                </span>
                <span
                  className={`font-semibold ${
                    user.smsNotificationsEnabled ? 'text-emerald-700' : 'text-zinc-600'
                  }`}
                >
                  {user.smsNotificationsEnabled
                    ? t('notifications.smsStatusEnabled')
                    : t('notifications.smsStatusDisabled')}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-zinc-700">
                  {t('notifications.smsConsentStatusLabel')}:
                </span>
                <span className="font-medium text-zinc-900">
                  {user.smsConsentAt
                    ? `${t('notifications.smsConsentGranted')} (${new Date(user.smsConsentAt).toLocaleDateString()})`
                    : t('notifications.smsConsentNotGranted')}
                </span>
              </div>
              {!user.phone && (
                <p className="pt-1 text-xs text-amber-700">
                  {t('notifications.addPhoneHint')}
                </p>
              )}
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 p-4 hover:bg-zinc-50">
              <input
                type="checkbox"
                checked={smsEnabled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setSmsEnabled(checked);
                  if (!checked) {
                    setSmsConsentAccepted(false);
                    setNotificationPrefError(null);
                  }
                }}
                className="mt-1 h-4 w-4 rounded border-zinc-300 text-emerald-700 focus:ring-emerald-600"
              />
              <div>
                <span className="block text-sm font-semibold text-zinc-900">
                  {t('notifications.smsToggleLabel')}
                </span>
                <span className="mt-0.5 block text-xs text-zinc-600">
                  {t('notifications.smsToggleDesc')}
                </span>
              </div>
            </label>

            {smsEnabled && (
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                <input
                  type="checkbox"
                  checked={smsConsentAccepted}
                  onChange={(e) => setSmsConsentAccepted(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-zinc-300 text-emerald-700 focus:ring-emerald-600"
                />
                <div>
                  <span className="block text-sm font-semibold text-zinc-900">
                    {t('notifications.smsConsentTitle')}
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-zinc-700">
                    {t('notifications.smsConsentDesc')}
                  </span>
                </div>
              </label>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              {(user.smsConsentAt || user.smsNotificationsEnabled) ? (
                <Button
                  type="button"
                  variant="secondary"
                  isLoading={withdrawingConsent}
                  disabled={savingNotifications || withdrawingConsent}
                  onClick={() => void handleWithdrawSmsConsent()}
                >
                  {withdrawingConsent
                    ? t('notifications.withdrawingConsent')
                    : t('notifications.withdrawConsentBtn')}
                </Button>
              ) : (
                <span />
              )}
              <Button
                type="submit"
                isLoading={savingNotifications}
                disabled={savingNotifications || withdrawingConsent}
              >
                {savingNotifications ? t('notifications.savingPref') : t('notifications.savePrefBtn')}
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
