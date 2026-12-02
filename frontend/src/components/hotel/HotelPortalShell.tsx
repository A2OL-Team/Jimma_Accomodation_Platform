'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { hasPermission, isHotelManager } from '@/lib/permissions';
import type { Locale } from '@/types/auth';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';

export function HotelPortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, hotelId, logout } = useAuth();
  const { locale, setLocale, t } = useLocale();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isManager = isHotelManager(user);

  const navItems = [
    { href: '/hotel', label: t('hotelPortal.navOverview'), visible: true },
    {
      href: '/hotel/reservations',
      label: t('hotelPortal.navReservations'),
      visible: isManager || hasPermission(user, 'VIEW_RESERVATIONS'),
    },
    {
      href: '/hotel/reservations/manual',
      label: t('hotelPortal.navManualBooking'),
      visible: isManager || hasPermission(user, 'RECORD_RESERVATION'),
    },
    {
      href: '/hotel/payments',
      label: t('hotelPortal.navPayments'),
      visible: isManager || hasPermission(user, 'VIEW_PAYMENTS'),
    },
    { href: '/hotel/inventory', label: t('hotelPortal.navInventory'), visible: true },
    { href: '/hotel/settings', label: t('hotelPortal.navSettings'), visible: isManager },
    { href: '/hotel/staff', label: t('hotelPortal.navStaff'), visible: isManager },
    { href: '/hotel/reports', label: t('hotelPortal.navReports'), visible: isManager },
  ].filter((item) => item.visible);

  if (!hotelId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm">
          <p className="text-base font-semibold text-zinc-900">{t('hotelPortal.noHotelAssigned')}</p>
          <div className="mt-4 flex justify-center gap-3">
            <Link href="/" className="text-sm font-medium text-emerald-700 hover:underline">
              {t('hotelPortal.backToPublic')}
            </Link>
            <Button variant="secondary" size="sm" onClick={() => void logout()}>
              {t('nav.logout')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-white lg:flex">
        <div className="border-b border-zinc-200 px-5 py-4">
          <Link href="/hotel" className="mb-2 inline-block">
            <BrandLogo className="h-7 w-auto rounded-md object-contain" alt={t('app.name')} />
          </Link>
          <p className="text-sm font-bold text-emerald-900">{t('hotelPortal.portalTitle')}</p>
          <p className="mt-0.5 text-xs text-zinc-500">
            {t('hotelPortal.hotelLabel')} #{hotelId}
          </p>
        </div>

        <nav aria-label="Hotel portal navigation" className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const active =
              item.href === '/hotel'
                ? pathname === '/hotel'
                : pathname === item.href ||
                  (item.href !== '/hotel/reservations' && pathname?.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`block rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-zinc-200 p-4 text-xs text-zinc-600">
          <Link href="/" className="font-medium text-emerald-700 hover:underline">
            ← {t('hotelPortal.backToPublic')}
          </Link>
        </div>
      </aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-4">
              <div>
                <BrandLogo className="mb-1.5 h-7 w-auto rounded-md object-contain" alt={t('app.name')} />
                <p className="text-sm font-bold text-emerald-900">{t('hotelPortal.portalTitle')}</p>
                <p className="text-xs text-zinc-500">
                  {t('hotelPortal.hotelLabel')} #{hotelId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label={t('actions.close')}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-100"
              >
                ✕
              </button>
            </div>
            <nav aria-label="Mobile hotel navigation" className="flex-1 space-y-1 p-3">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={`block rounded-lg px-3 py-2 text-sm font-medium ${
                    pathname === item.href
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white px-3 py-3 sm:gap-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Toggle portal menu"
              className="rounded-lg border border-zinc-300 p-2 text-zinc-700 hover:bg-zinc-100 lg:hidden"
            >
              ☰
            </button>
            <span className="text-sm font-semibold text-zinc-900 lg:hidden">
              {t('hotelPortal.portalTitle')}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <select
              aria-label={t('language.label')}
              value={locale}
              onChange={(e) => void setLocale(e.target.value as Locale)}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800"
            >
              <option value="en">{t('language.en')}</option>
              <option value="am">{t('language.am')}</option>
              <option value="or">{t('language.or')}</option>
            </select>

            <span className="hidden text-xs text-zinc-600 sm:inline">
              {user?.email} ({user?.role})
            </span>

            <Link
              href="/account"
              className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              {t('nav.account')}
            </Link>

            <Button variant="secondary" size="sm" onClick={() => void logout()}>
              {t('nav.logout')}
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
