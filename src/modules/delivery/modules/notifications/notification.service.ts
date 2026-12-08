import { DeliveryNotification } from '@prisma/client';
import { DeliveryNotificationRepository } from './notification.repository';

export interface DeliveryNotificationDto {
  id: string;
  title: string;
  body: string;
  message: string;
  timeLabel: string;
  category: string;
  orderId: string | null;
  isRead: boolean;
  createdAt: string;
}

export class DeliveryNotificationService {
  constructor(
    private readonly notifRepo: DeliveryNotificationRepository = new DeliveryNotificationRepository()
  ) {}

  private formatRelativeTime(date: Date): string {
    const diffMinutes = Math.floor((Date.now() - date.getTime()) / 60000);
    if (diffMinutes < 1) return 'Just now';
    if (diffMinutes < 60) return `${diffMinutes} mins ago`;
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours} hr${diffHours > 1 ? 's' : ''} ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Yesterday';
    return date.toLocaleDateString('en-US', { day: '2-digit', month: 'short' });
  }

  private toDto(row: DeliveryNotification): DeliveryNotificationDto {
    const createdAt =
      row.createdAt instanceof Date ? row.createdAt : new Date(String(row.createdAt));
    return {
      id: row.id,
      title: row.title,
      body: row.message,
      message: row.message,
      timeLabel: this.formatRelativeTime(createdAt),
      category: row.category,
      orderId: row.orderId ?? null,
      isRead: row.isRead,
      createdAt: createdAt.toISOString(),
    };
  }

  async getNotifications(partnerId: string): Promise<DeliveryNotificationDto[]> {
    const rows = await this.notifRepo.listByPartnerId(partnerId);
    return rows.map((r) => this.toDto(r));
  }

  async markRead(
    partnerId: string,
    notificationId: string
  ): Promise<DeliveryNotificationDto> {
    const updated = await this.notifRepo.markAsRead(partnerId, notificationId);
    return this.toDto(updated);
  }

  async markAllRead(partnerId: string): Promise<{ updatedCount: number }> {
    const updatedCount = await this.notifRepo.markAllAsRead(partnerId);
    return { updatedCount };
  }
}
