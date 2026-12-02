export interface InAppNotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  channel: 'IN_APP';
  status: 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED';
  isRead: boolean;
  readAt: string | null;
  sentAt: string | null;
  createdAt: string;
  reservationId: number | null;
  bookingRef: string | null;
  reservationStatus: string | null;
  hotelName: string | null;
}

export interface ListNotificationsResponse {
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  totalPages: number;
  notifications: InAppNotificationItem[];
}

export interface SmsDeliveryStatusItem {
  id: number;
  type: string;
  recipientMasked: string | null;
  status: 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED';
  errorMessage: string | null;
  retryCount: number;
  sentAt: string | null;
  createdAt: string;
  reservationId: number | null;
  bookingRef: string | null;
}

export interface UpdateSmsPreferenceRequest {
  smsNotificationsEnabled?: boolean;
  consentAccepted?: boolean;
  withdrawConsent?: boolean;
  notificationLocale?: 'en' | 'am' | 'or';
}

export interface UpdateSmsPreferenceResponse {
  inAppEnabled?: boolean;
  smsNotificationsEnabled: boolean;
  smsConsentAt: string | null;
  notificationLocale: 'en' | 'am' | 'or';
  hasValidEthiopianPhone: boolean;
  phoneMasked: string | null;
}
