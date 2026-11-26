'use client';

import React from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AdminPortalShell } from '@/components/admin/AdminPortalShell';

export default function AdminPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
      <AdminPortalShell>{children}</AdminPortalShell>
    </ProtectedRoute>
  );
}
