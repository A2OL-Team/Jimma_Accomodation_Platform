import type { AuthUser, StaffPermission } from '@/types/auth';

export function isSuperAdmin(user: AuthUser | null | undefined): boolean {
  return user?.role === 'SUPER_ADMIN';
}

export function isHotelManager(user: AuthUser | null | undefined): boolean {
  return user?.role === 'HOTEL_MANAGER';
}

export function isHotelStaff(user: AuthUser | null | undefined): boolean {
  return user?.role === 'HOTEL_STAFF';
}

export function getDefaultRouteForUser(user: AuthUser | null | undefined): string {
  if (!user) return '/login';
  if (user.role === 'SUPER_ADMIN') return '/admin';
  if (user.role === 'HOTEL_MANAGER' || user.role === 'HOTEL_STAFF') return '/hotel';
  return '/my-reservations';
}

export function isGuest(user: AuthUser | null | undefined): boolean {
  return user?.role === 'GUEST';
}

export function canAccessHotel(
  user: AuthUser | null | undefined,
  hotelId: number
): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (user.role === 'HOTEL_MANAGER' || user.role === 'HOTEL_STAFF') {
    return user.hotelId === hotelId;
  }
  return false;
}

export function hasPermission(
  user: AuthUser | null | undefined,
  permission: StaffPermission,
  hotelId?: number
): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (hotelId !== undefined && user.hotelId !== hotelId) return false;
  if (user.role === 'HOTEL_MANAGER') return true;
  if (user.role === 'HOTEL_STAFF') {
    return Array.isArray(user.permissions) && user.permissions.includes(permission);
  }
  return false;
}

export function hasAnyPermission(
  user: AuthUser | null | undefined,
  permissions: StaffPermission[],
  hotelId?: number
): boolean {
  return permissions.some((p) => hasPermission(user, p, hotelId));
}

export function canManageHotel(
  user: AuthUser | null | undefined,
  hotelId: number
): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  return user.role === 'HOTEL_MANAGER' && user.hotelId === hotelId;
}

export function canManageStaff(
  user: AuthUser | null | undefined,
  hotelId: number
): boolean {
  return canManageHotel(user, hotelId);
}

export function canViewPayments(
  user: AuthUser | null | undefined,
  hotelId?: number
): boolean {
  return hasPermission(user, 'VIEW_PAYMENTS', hotelId);
}

export function canVerifyPayments(
  user: AuthUser | null | undefined,
  hotelId?: number
): boolean {
  return hasPermission(user, 'MANAGE_PAYMENTS', hotelId);
}

export function canRecordReservations(
  user: AuthUser | null | undefined,
  hotelId?: number
): boolean {
  return hasPermission(user, 'RECORD_RESERVATION', hotelId);
}

export function canManageCheckIn(
  user: AuthUser | null | undefined,
  hotelId?: number
): boolean {
  return hasPermission(user, 'MANAGE_CHECKIN', hotelId);
}

export function canUpdateAvailability(
  user: AuthUser | null | undefined,
  hotelId?: number
): boolean {
  return hasPermission(user, 'UPDATE_AVAILABILITY', hotelId);
}
