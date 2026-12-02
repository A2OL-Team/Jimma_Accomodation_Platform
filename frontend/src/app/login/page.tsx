'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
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

function getSafeRedirect(raw: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return null;
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, user, isAuthenticated, isLoading } = useAuth();
  const { t } = useLocale();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const safeRedirect = getSafeRedirect(searchParams.get('redirect'));
  const reason = searchParams.get('reason');

  useEffect(() => {
    if (!isLoading && isAuthenticated && user) {
      router.replace(safeRedirect || getDefaultRouteForUser(user));
    }
  }, [isAuthenticated, isLoading, router, safeRedirect, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const errors: Record<string, string> = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = t('auth.errEmailInvalid');
    }
    if (!password) {
      errors.password = t('auth.errPasswordRequired');
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(true);

    try {
      const loggedInUser = await login({ email: trimmedEmail, password });
      router.replace(safeRedirect || getDefaultRouteForUser(loggedInUser));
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

  if (isLoading) {
    return (
      <div className="py-16">
        <LoadingSpinner label={t('states.loading')} />
      </div>
    );
  }

  return (
    <div className="w-full max-w-md">
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-3">
          <BrandLogo className="h-9 w-auto rounded-md object-contain" priority alt={t('app.name')} />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900">{t('auth.loginTitle')}</h1>
        <p className="mt-1.5 text-sm text-zinc-600">{t('auth.loginSubtitle')}</p>

        {reason === 'password_changed' && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
          >
            {t('auth.passwordChangedNotice')}
          </div>
        )}

        {reason === 'session_expired' && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
          >
            {t('auth.sessionExpiredNotice')}
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {submitError}
          </div>
        )}

        <form noValidate onSubmit={handleSubmit} className="mt-6 space-y-4">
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

          <div className="relative">
            <Input
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              label={t('auth.password')}
              placeholder={t('auth.passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
              className="pr-12"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              aria-pressed={showPassword}
              className="absolute right-2.5 top-[33px] inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {showPassword ? (
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
                  <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
                  <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
                  <path d="m2 2 20 20" />
                </svg>
              ) : (
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>

          <Button type="submit" isLoading={submitting} disabled={submitting} className="w-full" size="lg">
            {submitting ? t('auth.loggingIn') : t('auth.loginBtn')}
          </Button>
        </form>

        <GoogleSignInButton
          disabled={submitting}
          onSuccess={(loggedInUser) => {
            setSubmitError(null);
            router.replace(safeRedirect || getDefaultRouteForUser(loggedInUser));
          }}
          onError={(msg) => setSubmitError(msg)}
        />

        <p className="mt-6 text-center text-sm text-zinc-600">
          {t('auth.noAccountPrompt')}{' '}
          <Link href="/register" className="font-semibold text-emerald-700 hover:underline">
            {t('auth.createAccountLink')}
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-warm-cream text-deep-espresso">
      <PublicHeader />
      <main className="flex flex-1">
        {/* Split-screen layout */}
        <div className="flex w-full flex-col lg:flex-row">
          {/* Left side – Jimma accommodation image with forest-green fallback */}
          <div className="relative min-h-[220px] w-full overflow-hidden bg-[#1E4D3B] sm:min-h-[280px] lg:min-h-full lg:w-1/2">
            {!imgError && (
              <Image
                src="/images/login/login-image.jpg"
                alt="Jimma accommodation"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
                onError={() => setImgError(true)}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#1E4D3B]/90 via-[#1E4D3B]/45 to-[#1E4D3B]/30" />
            <div className="relative z-10 flex h-full flex-col justify-end p-6 text-white sm:p-10">
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-200">
                Jimma, Ethiopia
              </p>
              <h2 className="mt-1.5 text-xl font-bold tracking-tight sm:text-2xl lg:text-3xl">
                Hospitality in the Heart of Jimma
              </h2>
              <p className="mt-2 hidden max-w-md text-sm leading-relaxed text-emerald-100/90 sm:block">
                Verified hotels, rooms, and bed reservations with transparent pricing and local support.
              </p>
            </div>
          </div>

          {/* Right side – form */}
          <div className="flex w-full items-center justify-center bg-[#FAF6F0] px-4 py-10 sm:px-8 lg:w-1/2 lg:px-12">
            <Suspense fallback={<LoadingSpinner />}>
              <LoginContent />
            </Suspense>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
