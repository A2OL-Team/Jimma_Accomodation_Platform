'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from '@/context/AuthContext';
import type { Locale } from '@/types/auth';
import { enDictionary } from './dictionaries/en';
import { amDictionary } from './dictionaries/am';
import { orDictionary } from './dictionaries/or';

export const LOCALE_COOKIE_NAME = 'NEXT_LOCALE';
const SUPPORTED_LOCALES: Locale[] = ['en', 'am', 'or'];

type Dictionaries = {
  en: typeof enDictionary;
  am: typeof amDictionary;
  or: typeof orDictionary;
};

const dictionaries: Dictionaries = {
  en: enDictionary,
  am: amDictionary,
  or: orDictionary,
};

type NestedKeys<T> = {
  [K in keyof T & string]: T[K] extends Record<string, string>
    ? `${K}.${keyof T[K] & string}`
    : never;
}[keyof T & string];

export type TranslationKey = NestedKeys<typeof enDictionary>;

export interface LocaleContextValue {
  locale: Locale;
  setLocale: (nextLocale: Locale) => Promise<void>;
  t: (key: TranslationKey) => string;
}

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined);

function isSupportedLocale(value: unknown): value is Locale {
  return typeof value === 'string' && SUPPORTED_LOCALES.includes(value as Locale);
}

function readLocaleCookie(): Locale {
  if (typeof document === 'undefined') return 'en';
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${LOCALE_COOKIE_NAME}=`));
  const raw = match ? decodeURIComponent(match.split('=')[1] ?? '') : '';
  return isSupportedLocale(raw) ? raw : 'en';
}

function writeLocaleCookie(locale: Locale): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${LOCALE_COOKIE_NAME}=${encodeURIComponent(locale)}; path=/; max-age=31536000; SameSite=Lax`;
}

function lookupKey(dict: Record<string, Record<string, string>>, key: string): string | undefined {
  const [section, item] = key.split('.');
  if (!section || !item) return undefined;
  return dict[section]?.[item];
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, updateProfile, user } = useAuth();
  const [explicitLocale, setExplicitLocale] = useState<Locale | null>(() => {
    const cookieVal = readLocaleCookie();
    return cookieVal !== 'en' ? cookieVal : null;
  });

  const locale: Locale =
    explicitLocale ??
    (user?.locale && isSupportedLocale(user.locale) ? user.locale : 'en');

  // Keep <html lang="..."> synchronized
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLocale = useCallback(
    async (nextLocale: Locale): Promise<void> => {
      if (!isSupportedLocale(nextLocale)) return;
      setExplicitLocale(nextLocale);
      writeLocaleCookie(nextLocale);

      if (isAuthenticated) {
        try {
          await updateProfile({ locale: nextLocale });
        } catch {
          // Local UI language remains updated even if profile sync fails
        }
      }
    },
    [isAuthenticated, updateProfile]
  );

  const t = useCallback(
    (key: TranslationKey): string => {
      const activeDict = dictionaries[locale] as unknown as Record<string, Record<string, string>>;
      const fallbackDict = dictionaries.en as unknown as Record<string, Record<string, string>>;
      return lookupKey(activeDict, key) ?? lookupKey(fallbackDict, key) ?? key;
    },
    [locale]
  );

  const value = useMemo<LocaleContextValue>(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error('useLocale must be used within a LocaleProvider');
  }
  return ctx;
}
