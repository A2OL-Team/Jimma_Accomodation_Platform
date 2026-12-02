'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { ApiClientError } from '@/lib/api-client';
import { getDefaultRouteForUser } from '@/lib/permissions';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

export default function RegisterPage() {
  const router = useRouter();
  const { register, user, isAuthenticated, isLoading } = useAuth();
  const { t } = useLocale();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && isAuthenticated && user) {
      router.replace(getDefaultRouteForUser(user));
    }
  }, [isAuthenticated, isLoading, router, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const errors: Record<string, string> = {};
    const trimmedEmail = email.trim();
    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedFirst) {
      errors.firstName = t('auth.errFirstNameRequired');
    }
    if (!trimmedLast) {
      errors.lastName = t('auth.errLastNameRequired');
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = t('auth.errEmailInvalid');
    }
    if (trimmedPhone.length > 32) {
      errors.phone = t('auth.errPhoneTooLong');
    }
    if (password.length < 8) {
      errors.password = t('auth.errPasswordMin');
    }
    if (confirmPassword !== password) {
      errors.confirmPassword = t('auth.errPasswordMismatch');
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(true);

    try {
      const registeredUser = await register({
        email: trimmedEmail,
        password,
        firstName: trimmedFirst,
        lastName: trimmedLast,
        ...(trimmedPhone ? { phone: trimmedPhone } : {}),
      });
      router.replace(getDefaultRouteForUser(registeredUser));
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError(t('states.genericError'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-warm-cream text-deep-espresso">
      <PublicHeader />
      <main className="flex-1">
        {isLoading ? (
          <div className="py-16">
            <LoadingSpinner label={t('states.loading')} />
          </div>
        ) : (
          <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
            <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="mb-3">
                <BrandLogo className="h-9 w-auto rounded-md object-contain" priority alt={t('app.name')} />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
                {t('auth.registerTitle')}
              </h1>
              <p className="mt-1.5 text-sm text-zinc-600">{t('auth.registerSubtitle')}</p>

              {submitError && (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  {submitError}
                </div>
              )}

              <form noValidate onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    name="firstName"
                    autoComplete="given-name"
                    label={t('auth.firstName')}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    error={fieldErrors.firstName}
                    required
                  />
                  <Input
                    name="lastName"
                    autoComplete="family-name"
                    label={t('auth.lastName')}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    error={fieldErrors.lastName}
                    required
                  />
                </div>

                <Input
                  type="email"
                  name="email"
                  autoComplete="email"
                  label={t('auth.email')}
                  placeholder={t('auth.emailPlaceholder')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={fieldErrors.email}
                  required
                />

                <Input
                  type="tel"
                  name="phone"
                  autoComplete="tel"
                  label={t('auth.phone')}
                  placeholder={t('auth.phonePlaceholder')}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  error={fieldErrors.phone}
                />

                <Input
                  type="password"
                  name="password"
                  autoComplete="new-password"
                  label={t('auth.password')}
                  placeholder={t('auth.passwordPlaceholder')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={fieldErrors.password}
                  required
                />

                <Input
                  type="password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  label={t('auth.confirmPassword')}
                  placeholder={t('auth.confirmPasswordPlaceholder')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  error={fieldErrors.confirmPassword}
                  required
                />

                <Button
                  type="submit"
                  isLoading={submitting}
                  disabled={submitting}
                  className="w-full"
                  size="lg"
                >
                  {submitting ? t('auth.registering') : t('auth.registerBtn')}
                </Button>
              </form>

              <GoogleSignInButton
                disabled={submitting}
                onSuccess={(registeredUser) => {
                  setSubmitError(null);
                  router.replace(getDefaultRouteForUser(registeredUser));
                }}
                onError={(msg) => setSubmitError(msg)}
              />

              <p className="mt-6 text-center text-sm text-zinc-600">
                {t('auth.haveAccountPrompt')}{' '}
                <Link href="/login" className="font-semibold text-emerald-700 hover:underline">
                  {t('auth.signInLink')}
                </Link>
              </p>
            </div>
          </div>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
