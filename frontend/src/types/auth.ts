export type UserRole = 'SUPER_ADMIN' | 'HOTEL_MANAGER' | 'HOTEL_STAFF' | 'GUEST';

export type StaffPermission =
  | 'RECORD_RESERVATION'
  | 'UPDATE_AVAILABILITY'
  | 'VIEW_RESERVATIONS'
  | 'MANAGE_CHECKIN'
  | 'VIEW_PAYMENTS'
  | 'MANAGE_PAYMENTS';

export type Locale = 'en' | 'am' | 'or';

export interface AuthUser {
  id: number;
  uuid: string;
  email: string | null;
  role: UserRole;
  hotelId?: number;
  permissions?: StaffPermission[];
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  locale?: Locale;
  notificationLocale?: Locale;
  smsNotificationsEnabled?: boolean;
  smsConsentAt?: string | null;
  isActive?: boolean;
  createdAt?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterGuestRequest {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
}

export interface AuthSessionResponse {
  user: AuthUser;
  accessToken: string;
}

export interface UpdateProfileRequest {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  locale?: Locale;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}
