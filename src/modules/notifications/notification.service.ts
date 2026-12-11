import { prisma } from '../../config/database';

export interface NotificationClientModel {
  id: string;
  title: string;
  message: string;
  time: string;
  isRead: boolean;
  type: string; // 'order', 'offer', 'system'
  orderId?: string;
}

export class NotificationService {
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

  async getUserNotifications(userId: string): Promise<NotificationClientModel[]> {
    try {
      const rows = await prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });

      if (rows.length > 0) {
        return rows.map((row) => ({
          id: row.id,
          title: row.title,
          message: row.message,
          time: this.formatRelativeTime(
            row.createdAt instanceof Date
              ? row.createdAt
              : new Date(String(row.createdAt))
          ),
          isRead: row.isRead,
          type: row.type.toLowerCase(),
          orderId: row.orderId ?? undefined,
        }));
      }
    } catch {
      // Offline / unauthenticated fallback below
    }

    return [];
  }
}
