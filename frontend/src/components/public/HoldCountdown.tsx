'use client';

import React, { useEffect, useState } from 'react';
import { useLocale } from '@/i18n/LocaleContext';

function computeRemainingSeconds(expiresAt: string): number {
  const target = new Date(expiresAt).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.max(0, Math.floor((target - Date.now()) / 1000));
}

export function HoldCountdown({ expiresAt }: { expiresAt: string | null }) {
  const { t } = useLocale();
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    expiresAt ? computeRemainingSeconds(expiresAt) : 0
  );

  useEffect(() => {
    if (!expiresAt) return;
    const interval = setInterval(() => {
      setRemainingSeconds(computeRemainingSeconds(expiresAt));
    }, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  if (!expiresAt) return null;

  const isExpired = remainingSeconds <= 0;
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const formatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  if (isExpired) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
      >
        <p className="font-semibold">{t('booking.holdCountdownLabel')}: 00:00</p>
        <p className="mt-1">{t('booking.holdExpiredWarning')}</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{t('booking.holdCountdownLabel')}</span>
        <span className="font-mono text-lg font-bold text-amber-950" data-testid="hold-timer">
          {formatted}
        </span>
      </div>
      <p className="mt-1 text-xs text-amber-800">{t('booking.holdActiveNote')}</p>
    </div>
  );
}
