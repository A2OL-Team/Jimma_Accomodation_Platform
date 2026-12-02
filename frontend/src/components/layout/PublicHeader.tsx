'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { isHotelManager, isHotelStaff, isSuperAdmin } from '@/lib/permissions';
import type { Locale } from '@/types/auth';
import { Button } from '@/components/ui/Button';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { NotificationBell } from '@/components/layout/NotificationBell';

export function PublicHeader() {
  const pathname = usePathname();
  const { user, isAuthenticated, logout } = useAuth();
  const { locale, setLocale, t } = useLocale();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { href: '/', label: t('nav.home') },
    { href: '/hotels', label: t('nav.hotels') },
    { href: '/lookup', label: t('nav.lookup') },
    { href: '/my-reservations', label: t('nav.myReservations') },
  ];

  const dashboardHref = isSuperAdmin(user)
    ? '/admin'
    : isHotelManager(user) || isHotelStaff(user)
      ? '/hotel'
      : null;

  const handleLocaleChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    await setLocale(e.target.value as Locale);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-emerald-900/40 bg-forest-green/95 text-white backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-white/70"
        >
          <BrandLogo className="h-8 w-auto shrink-0 rounded-md object-contain shadow-sm sm:h-9" priority alt={t('app.name')} />
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
          {navItems.map((item) => {
            const isActive =
              item.href === '/' ? pathname === '/' : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 motion-reduce:transition-none ${isActive
                    ? 'bg-white/15 text-white'
                    : 'text-emerald-100 hover:-translate-y-px hover:bg-white/10 hover:text-white motion-reduce:transform-none'
                  }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <label htmlFor="header-locale-select" className="sr-only">
            {t('language.label')}
          </label>
          <select
            id="header-locale-select"
            value={locale}
            onChange={handleLocaleChange}
            aria-label={t('language.label')}
            className="rounded-lg border border-white/25 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-zinc-900 focus:outline-none focus:ring-2 focus:ring-white"
          >
            <option value="en">{t('language.en')}</option>
            <option value="am">{t('language.am')}</option>
            <option value="or">{t('language.or')}</option>
          </select>

          {isAuthenticated && user ? (
            <div className="flex items-center gap-2">
              <NotificationBell />
              {dashboardHref && (
                <Link
                  href={dashboardHref}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 transition-all duration-200 ease-out hover:-translate-y-px hover:bg-white hover:shadow-sm active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none motion-reduce:transform-none"
                >
                  {t('nav.dashboard')}
                </Link>
              )}
              <Link
                href="/account"
                className="rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-all duration-200 ease-out hover:-translate-y-px hover:bg-white/20 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none motion-reduce:transform-none"
              >
                {t('nav.account')}
              </Link>
              <Button variant="secondary" size="sm" onClick={() => void logout()}>
                {t('nav.logout')}
              </Button>
            </div>
          ) : (
            <Link
              href="/login"
              className="rounded-lg bg-white px-3.5 py-1.5 text-sm font-semibold text-forest-green shadow-sm transition-all duration-200 ease-out hover:-translate-y-px hover:bg-emerald-50 hover:shadow-md active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none motion-reduce:transform-none"
            >
              {t('nav.login')}
            </Link>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
          {isAuthenticated && user && <NotificationBell />}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label="Toggle navigation menu"
            className="inline-flex items-center justify-center rounded-lg border border-white/30 p-2 text-white hover:bg-white/10"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              {mobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="border-t border-zinc-200 bg-white px-4 py-4 md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const isActive =
                item.href === '/' ? pathname === '/' : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-emerald-50 text-emerald-800' : 'text-zinc-700 hover:bg-zinc-100'
                    }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-4 flex flex-col gap-3 border-t border-zinc-100 pt-4">
            <div className="flex items-center justify-between">
              <label htmlFor="mobile-locale-select" className="text-xs font-medium text-zinc-600">
                {t('language.label')}
              </label>
              <select
                id="mobile-locale-select"
                value={locale}
                onChange={handleLocaleChange}
                className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800"
              >
                <option value="en">{t('language.en')}</option>
                <option value="am">{t('language.am')}</option>
                <option value="or">{t('language.or')}</option>
              </select>
            </div>

            {isAuthenticated && user ? (
              <div className="flex flex-col gap-2">
                {dashboardHref && (
                  <Link
                    href={dashboardHref}
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-center text-sm font-semibold text-emerald-800 transition-all duration-200 ease-out hover:bg-emerald-100 active:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none"
                  >
                    {t('nav.dashboard')}
                  </Link>
                )}
                <Link
                  href="/account"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-center text-sm font-medium text-zinc-800 transition-all duration-200 ease-out hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none"
                >
                  {t('nav.account')}
                </Link>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void logout();
                  }}
                >
                  {t('nav.logout')}
                </Button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-center text-sm font-medium text-white transition-all duration-200 ease-out hover:bg-emerald-800 active:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none"
              >
                {t('nav.login')}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
