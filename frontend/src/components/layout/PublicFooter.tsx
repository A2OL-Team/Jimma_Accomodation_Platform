'use client';

import React from 'react';
import Link from 'next/link';
import { useLocale } from '@/i18n/LocaleContext';

export function PublicFooter() {
  const { t } = useLocale();

  return (
    <footer className="border-t border-zinc-200 bg-zinc-950 text-zinc-300">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
        <div>
          <div className="flex items-center gap-2.5 text-white">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-xs font-bold text-white"
            >
              JA
            </span>
            <span className="text-base font-bold">{t('app.name')}</span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">{t('home.footerAbout')}</p>
        </div>

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white">
            {t('home.footerLinksTitle')}
          </h3>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/" className="hover:text-white transition-colors">
                {t('nav.home')}
              </Link>
            </li>
            <li>
              <Link href="/hotels" className="hover:text-white transition-colors">
                {t('nav.hotels')}
              </Link>
            </li>
            <li>
              <Link href="/lookup" className="hover:text-white transition-colors">
                {t('nav.lookup')}
              </Link>
            </li>
            <li>
              <Link href="/my-reservations" className="hover:text-white transition-colors">
                {t('nav.myReservations')}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white">
            {t('home.footerSupportTitle')}
          </h3>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">{t('home.footerSupportNote')}</p>
          <div className="mt-4">
            <Link
              href="/lookup"
              className="inline-flex items-center rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800"
            >
              {t('nav.lookup')}
            </Link>
          </div>
        </div>
      </div>

      <div className="border-t border-zinc-800 px-4 py-4 text-center text-xs text-zinc-500">
        © {new Date().getFullYear()} {t('home.footerCopyright')}
      </div>
    </footer>
  );
}
