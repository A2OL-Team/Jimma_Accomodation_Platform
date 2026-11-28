'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { ApiClientError } from '@/lib/api-client';
import { getDefaultRouteForUser } from '@/lib/permissions';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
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
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900">{t('auth.loginTitle')}</h1>
        <p className="mt-1.5 text-sm text-zinc-600">{t('auth.loginSubtitle')}</p>

        {reason === 'password_changed' && (
          <div role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {t('auth.passwordChangedNotice')}
          </div>
        )}

        {reason === 'session_expired' && (
          <div role="status" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {t('auth.sessionExpiredNotice')}
          </div>
        )}

        {submitError && (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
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

          <Input
            type="password"
            name="password"
            autoComplete="current-password"
            label={t('auth.password')}
            placeholder={t('auth.passwordPlaceholder')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            required
          />

          <Button type="submit" isLoading={submitting} disabled={submitting} className="w-full" size="lg">
            {submitting ? t('auth.loggingIn') : t('auth.loginBtn')}
          </Button>
        </form>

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
  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900">
      <PublicHeader />
      <main className="flex-1">
        {/* Split-screen layout */}
        <div className="flex flex-col lg:flex-row h-full">
          {/* Left side – image with overlay */}
          <div className="relative w-full lg:w-1/2 h-64 lg:h-auto bg-[#1E4D3B]">
            <img
              src="/images/login/login-image.jpg"
              alt="Login"
              className="object-cover w-full h-full"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <div className="absolute inset-0 bg-[#1E4D3B] opacity-50" />
          </div>
          {/* Right side – form */}
          <div className="flex w-full lg:w-1/2 items-center justify-center bg-[#FAF6F0] p-8">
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
