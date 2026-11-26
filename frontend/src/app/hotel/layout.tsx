'use client';

import React from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { HotelPortalShell } from '@/components/hotel/HotelPortalShell';

export default function HotelPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={['HOTEL_MANAGER', 'HOTEL_STAFF']}>
      <HotelPortalShell>{children}</HotelPortalShell>
    </ProtectedRoute>
  );
}
