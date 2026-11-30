'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { notificationApi } from '@/services/notification-api';
import type { InAppNotificationItem } from '@/types/notification';

export function NotificationBell() {
  const { isAuthenticated } = useAuth();
  const { locale, t } = useLocale();

  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<InAppNotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<number | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);

  const fetchUnreadCount = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await notificationApi.getUnreadCount();
      setUnreadCount(res.unreadCount);
    } catch {
      // Non-blocking background poll
    }
  }, [isAuthenticated]);

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError(null);
    try {
      const res = await notificationApi.listMyNotifications({ page: 1, limit: 15 });
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, t]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const initialTimer = setTimeout(() => {
      void fetchUnreadCount();
    }, 0);
    const interval = setInterval(() => {
      void fetchUnreadCount();
    }, 30_000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [isAuthenticated, fetchUnreadCount]);

  const handleToggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        void loadNotifications();
      }
      return next;
    });
  };

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  if (!isAuthenticated) return null;

  const handleMarkAsRead = async (id: number) => {
    if (markingId === id) return;
    setMarkingId(id);
    try {
      const res = await notificationApi.markAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true, readAt: res.readAt } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      // Keep UI responsive
    } finally {
      setMarkingId(null);
    }
  };

  const formatDateTime = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={t('notifications.bellLabel')}
        aria-expanded={open}
        data-testid="notification-bell-btn"
        className="relative inline-flex items-center justify-center rounded-lg border border-white/25 bg-white/10 p-2 text-white transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white"
      >
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {unreadCount > 0 && (
          <span
            data-testid="notification-unread-badge"
            className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-zinc-950 shadow"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label={t('notifications.panelTitle')}
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-zinc-100 bg-zinc-50 px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-zinc-900">
                {t('notifications.panelTitle')}
              </h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                  {unreadCount} {t('notifications.unreadLabel')}
                </span>
              )}
            </div>
            <Link
              href="/account#notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-emerald-700 hover:underline"
            >
              {t('notifications.settingsLink')}
            </Link>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-zinc-100">
            {loading ? (
              <div className="px-4 py-8 text-center text-xs text-zinc-500">
                {t('states.loading')}
              </div>
            ) : error ? (
              <div className="px-4 py-6 text-center text-xs text-red-600">{error}</div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-zinc-500">
                {t('notifications.empty')}
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className={`px-4 py-3 transition ${
                    item.isRead
                      ? 'bg-white'
                      : 'border-l-4 border-emerald-600 bg-emerald-50/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={`text-xs ${
                        item.isRead
                          ? 'font-medium text-zinc-800'
                          : 'font-semibold text-zinc-950'
                      }`}
                    >
                      {item.title}
                    </p>
                    {!item.isRead && (
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-600">{item.message}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                    <span>{formatDateTime(item.createdAt)}</span>
                    <div className="flex items-center gap-3">
                      {item.bookingRef && (
                        <Link
                          href="/my-reservations"
                          onClick={() => setOpen(false)}
                          className="font-medium text-emerald-700 hover:underline"
                        >
                          {t('notifications.viewReservation')}
                        </Link>
                      )}
                      {!item.isRead && (
                        <button
                          type="button"
                          disabled={markingId === item.id}
                          onClick={() => void handleMarkAsRead(item.id)}
                          className="font-semibold text-zinc-700 hover:text-emerald-800 hover:underline disabled:opacity-50"
                        >
                          {t('notifications.markRead')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
