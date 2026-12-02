'use client';

import React from 'react';
import Link from 'next/link';
import { useLocale } from '@/i18n/LocaleContext';
import { BrandLogo } from '@/components/ui/BrandLogo';

export function PublicFooter() {
  const { t } = useLocale();

  return (
    <footer className="border-t border-zinc-200 bg-zinc-950 text-zinc-300">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
        <div>
          <div className="flex items-center text-white">
            <BrandLogo className="h-8 w-auto rounded-md object-contain" alt={t('app.name')} />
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
          <div className="mt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              {t('home.footerContactTitle')}
            </h4>
            <div className="mt-3 flex items-center gap-3">
              <a
                href="tel:+251984744325"
                title={t('home.footerContactCallTooltip')}
                aria-label={`${t('home.footerContactPhone')}: +251984744325`}
                className="group relative inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-emerald-400 transition-all duration-200 hover:scale-105 hover:border-emerald-500/60 hover:bg-emerald-500/15 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
              >
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  {t('home.footerContactCallTooltip')}
                </span>
              </a>

              <a
                href="https://t.me/Yoel2493"
                target="_blank"
                rel="noopener noreferrer"
                title={t('home.footerContactTelegram')}
                aria-label={`${t('home.footerContactTelegram')}: @Yoel2493`}
                className="group relative inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-emerald-400 transition-all duration-200 hover:scale-105 hover:border-emerald-500/60 hover:bg-emerald-500/15 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
              >
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m22 2-7 20-4-9-9-4Z" />
                  <path d="M22 2 11 13" />
                </svg>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  {t('home.footerContactTelegram')}
                </span>
              </a>

              <a
                href="mailto:eyuela3100@gmail.com"
                title={t('home.footerContactEmailTooltip')}
                aria-label={`${t('home.footerContactEmail')}: eyuela3100@gmail.com`}
                className="group relative inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-emerald-400 transition-all duration-200 hover:scale-105 hover:border-emerald-500/60 hover:bg-emerald-500/15 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
              >
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  {t('home.footerContactEmailTooltip')}
                </span>
              </a>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-zinc-800 px-4 py-4 text-center text-xs text-zinc-500">
        © {new Date().getFullYear()} {t('home.footerCopyright')}
      </div>
    </footer>
  );
}
