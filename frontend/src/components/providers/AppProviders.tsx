'use client';

import React from 'react';
import { AuthProvider } from '@/context/AuthContext';
import { LocaleProvider } from '@/i18n/LocaleContext';

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <LocaleProvider>{children}</LocaleProvider>
    </AuthProvider>
  );
}
