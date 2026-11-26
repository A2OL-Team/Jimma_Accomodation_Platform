import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { AuthProvider } from '@/context/AuthContext';
import { LocaleProvider, useLocale } from '@/i18n/LocaleContext';
import { apiClient } from '@/lib/api-client';

function LocaleProbe() {
  const { locale, setLocale, t } = useLocale();
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="title">{t('app.name')}</span>
      <button onClick={() => void setLocale('am')}>AM</button>
      <button onClick={() => void setLocale('or')}>OR</button>
    </div>
  );
}

describe('LocaleContext', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = 'NEXT_LOCALE=; path=/; max-age=0';
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('Unauthenticated'));
  });

  it('defaults to English, switches to Amharic and Afaan Oromoo, and persists NEXT_LOCALE cookie', async () => {
    render(
      <AuthProvider>
        <LocaleProvider>
          <LocaleProbe />
        </LocaleProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('locale').textContent).toBe('en');
    });
    expect(screen.getByTestId('title').textContent).toBe('Jimma Accommodation Platform');

    await act(async () => {
      screen.getByText('AM').click();
    });
    expect(screen.getByTestId('locale').textContent).toBe('am');
    expect(screen.getByTestId('title').textContent).toBe('የጅማ ማረፊያ መድረክ');
    expect(document.cookie).toContain('NEXT_LOCALE=am');
    expect(document.documentElement.lang).toBe('am');

    await act(async () => {
      screen.getByText('OR').click();
    });
    expect(screen.getByTestId('locale').textContent).toBe('or');
    expect(screen.getByTestId('title').textContent).toBe('Waltajjii Qabsiisa Mana Bultii Jimmaa');
    expect(document.cookie).toContain('NEXT_LOCALE=or');
    expect(document.documentElement.lang).toBe('or');
  });
});
