import { apiClient } from '@/lib/api-client';
import type {
  ListNotificationsResponse,
  SmsDeliveryStatusItem,
  UpdateSmsPreferenceRequest,
  UpdateSmsPreferenceResponse,
} from '@/types/notification';

export const notificationApi = {
  listMyNotifications(params?: {
    page?: number;
    limit?: number;
    unreadOnly?: boolean;
  }): Promise<ListNotificationsResponse> {
    return apiClient.get<ListNotificationsResponse>('/notifications', {
      params: {
        page: params?.page,
        limit: params?.limit,
        unreadOnly: params?.unreadOnly ? 'true' : undefined,
      },
    });
  },

  getUnreadCount(): Promise<{ unreadCount: number }> {
    return apiClient.get<{ unreadCount: number }>('/notifications/unread-count');
  },

  markAsRead(notificationId: number): Promise<{ id: number; isRead: boolean; readAt: string | null }> {
    return apiClient.patch<{ id: number; isRead: boolean; readAt: string | null }>(
      `/notifications/${notificationId}/read`,
      {}
    );
  },

  getMySmsStatuses(reservationId?: number): Promise<{ statuses: SmsDeliveryStatusItem[] }> {
    return apiClient.get<{ statuses: SmsDeliveryStatusItem[] }>('/notifications/sms-status', {
      params: reservationId ? { reservationId } : undefined,
    });
  },

  getPreferences(): Promise<UpdateSmsPreferenceResponse> {
    return apiClient.get<UpdateSmsPreferenceResponse>('/notifications/preferences');
  },

  updateSmsPreference(payload: UpdateSmsPreferenceRequest): Promise<UpdateSmsPreferenceResponse> {
    return apiClient.patch<UpdateSmsPreferenceResponse>('/notifications/preferences', payload);
  },
};
