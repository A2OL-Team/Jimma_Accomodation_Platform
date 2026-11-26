'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { getDefaultRouteForUser } from '@/lib/permissions';
import type { UserRole } from '@/types/auth';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

export interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isLoading } = useAuth();
  const { t } = useLocale();

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated || !user) {
      const target = pathname && pathname.startsWith('/') ? pathname : '/account';
      router.replace(`/login?redirect=${encodeURIComponent(target)}`);
      return;
    }

    if (allowedRoles && !allowedRoles.includes(user.role)) {
      router.replace(getDefaultRouteForUser(user));
    }
  }, [allowedRoles, isAuthenticated, isLoading, pathname, router, user]);

  if (isLoading) {
    return (
      <div className="py-16">
        <LoadingSpinner label={t('states.loading')} />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return null;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return null;
  }

  return <>{children}</>;
}
