'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { ApiClientError } from '@/lib/api-client';
import type { AuthUser } from '@/types/auth';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              locale?: string;
              width?: number;
            }
          ) => void;
        };
      };
    };
  }
}

interface GoogleSignInButtonProps {
  disabled?: boolean;
  onSuccess: (user: AuthUser) => void;
  onError: (message: string) => void;
}

export function GoogleSignInButton({
  disabled = false,
  onSuccess,
  onError,
}: GoogleSignInButtonProps) {
  const { googleLogin } = useAuth();
  const { locale, t } = useLocale();
  const buttonContainerRef = useRef<HTMLDivElement | null>(null);
  const [gisReady, setGisReady] = useState(false);
  const [busy, setBusy] = useState(false);

  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
  // Map app locales to ISO 639-1 host language codes supported by Google Identity Services
  const gisLocale = locale === 'or' ? 'om' : locale;

  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  const googleLoginRef = useRef(googleLogin);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
    onErrorRef.current = onError;
    googleLoginRef.current = googleLogin;
  }, [onSuccess, onError, googleLogin]);

  useEffect(() => {
    if (!clientId) return;

    let cancelled = false;

    const initializeGis = () => {
      const idApi = window.google?.accounts?.id;
      const container = buttonContainerRef.current;
      if (!idApi || !container || cancelled) return false;

      idApi.initialize({
        client_id: clientId,
        callback: async (response) => {
          if (!response.credential) {
            onErrorRef.current(t('auth.googleSignInFailed'));
            return;
          }
          setBusy(true);
          try {
            const user = await googleLoginRef.current(response.credential);
            onSuccessRef.current(user);
          } catch (err) {
            if (err instanceof ApiClientError) {
              onErrorRef.current(err.message);
            } else {
              onErrorRef.current(t('auth.googleSignInFailed'));
            }
          } finally {
            setBusy(false);
          }
        },
      });

      container.innerHTML = '';
      idApi.renderButton(container, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        locale: gisLocale,
        width: container.offsetWidth > 0 ? Math.min(container.offsetWidth, 400) : 360,
      });
      setGisReady(true);
      return true;
    };

    if (initializeGis()) {
      return () => {
        cancelled = true;
      };
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src^="https://accounts.google.com/gsi/client"]'
    );
    const script = existingScript ?? document.createElement('script');
    if (!existingScript) {
      script.src = `https://accounts.google.com/gsi/client?hl=${encodeURIComponent(gisLocale)}`;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const handleLoad = () => {
      initializeGis();
    };
    script.addEventListener('load', handleLoad);

    return () => {
      cancelled = true;
      script.removeEventListener('load', handleLoad);
    };
  }, [clientId, gisLocale, t]);

  const handleFallbackClick = () => {
    if (disabled || busy) return;
    if (!clientId) {
      onError(t('auth.googleUnavailable'));
      return;
    }
    onError(t('auth.googleSignInFailed'));
  };

  return (
    <div className="mt-4">
      <div className="relative flex items-center py-2">
        <div className="flex-grow border-t border-zinc-200" />
        <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wider text-zinc-400">
          {t('auth.orDivider')}
        </span>
        <div className="flex-grow border-t border-zinc-200" />
      </div>

      <div
        ref={buttonContainerRef}
        className={gisReady && clientId ? 'mt-2 flex justify-center' : 'hidden'}
      />

      {(!gisReady || !clientId) && (
        <button
          type="button"
          onClick={handleFallbackClick}
          disabled={disabled || busy}
          className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-3 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 shadow-sm transition-colors hover:bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          <span>{t('auth.continueWithGoogle')}</span>
        </button>
      )}
    </div>
  );
}
