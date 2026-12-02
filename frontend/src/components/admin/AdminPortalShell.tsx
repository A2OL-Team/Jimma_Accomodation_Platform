'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLocale, type TranslationKey } from '@/i18n/LocaleContext';
import type { Locale } from '@/types/auth';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';

interface NavItem {
  href: string;
  labelKey: TranslationKey;
}

const ADMIN_NAV_ITEMS: NavItem[] = [
  { href: '/admin', labelKey: 'adminPortal.navOverview' },
  { href: '/admin/hotels', labelKey: 'adminPortal.navHotels' },
  { href: '/admin/users', labelKey: 'adminPortal.navUsers' },
  { href: '/admin/reservations', labelKey: 'adminPortal.navReservations' },
  { href: '/admin/payments', labelKey: 'adminPortal.navPayments' },
  { href: '/admin/commissions', labelKey: 'adminPortal.navCommissions' },
  { href: '/admin/reports', labelKey: 'adminPortal.navReports' },
  { href: '/admin/audit-logs', labelKey: 'adminPortal.navAuditLogs' },
];

export function AdminPortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { locale, setLocale, t } = useLocale();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const activeNavItem = ADMIN_NAV_ITEMS.find((item) =>
    item.href === '/admin' ? pathname === '/admin' : pathname?.startsWith(item.href)
  );

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-white lg:flex">
        <div className="border-b border-zinc-200 px-5 py-4">
          <Link href="/admin" className="mb-2 inline-block">
            <BrandLogo className="h-7 w-auto rounded-md object-contain" alt={t('app.name')} />
          </Link>
          <p className="text-sm font-bold text-emerald-900">{t('adminPortal.portalTitle')}</p>
          <p className="mt-0.5 text-xs text-zinc-500">{t('adminPortal.platformLabel')}</p>
        </div>

        <nav aria-label="Admin portal navigation" className="flex-1 space-y-1 p-3">
          {ADMIN_NAV_ITEMS.map((item) => {
            const active =
              item.href === '/admin' ? pathname === '/admin' : pathname?.startsWith(item.href);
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
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-zinc-200 p-4 text-xs text-zinc-600">
          <Link href="/" className="font-medium text-emerald-700 hover:underline">
            ← {t('adminPortal.backToPublic')}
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
                <p className="text-sm font-bold text-emerald-900">{t('adminPortal.portalTitle')}</p>
                <p className="text-xs text-zinc-500">{t('adminPortal.platformLabel')}</p>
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
            <nav aria-label="Mobile admin navigation" className="flex-1 space-y-1 p-3">
              {ADMIN_NAV_ITEMS.map((item) => {
                const active =
                  item.href === '/admin' ? pathname === '/admin' : pathname?.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSidebarOpen(false)}
                    className={`block rounded-lg px-3 py-2 text-sm font-medium ${
                      active
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    {t(item.labelKey)}
                  </Link>
                );
              })}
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
              aria-label="Toggle admin menu"
              className="rounded-lg border border-zinc-300 p-2 text-zinc-700 hover:bg-zinc-100 lg:hidden"
            >
              ☰
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-zinc-500">
              <Link href="/admin" className="font-semibold text-zinc-700 hover:text-emerald-800">
                {t('adminPortal.portalTitle')}
              </Link>
              {activeNavItem && activeNavItem.href !== '/admin' && (
                <>
                  <span>/</span>
                  <span className="font-medium text-zinc-900">{t(activeNavItem.labelKey)}</span>
                </>
              )}
            </nav>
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
