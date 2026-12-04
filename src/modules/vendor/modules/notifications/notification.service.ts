import { prisma } from '../../../../config/database';
import { VendorDiskStore } from '../../utils/vendor-disk-store';

export interface VendorNotificationRecord {
  id: string;
  vendorId: string;
  title: string;
  message: string;
  type: 'order' | 'payment' | 'system';
  orderId?: string | null;
  isRead: boolean;
  createdAt: string;
}

const NOTIF_FILE = 'vendor_notifications.json';

export class VendorNotificationService {
  private mapRow(raw: Record<string, unknown>): VendorNotificationRecord {
    return {
      id: String(raw.id),
      vendorId: String(raw.vendorId),
      title: String(raw.title),
      message: String(raw.message),
      type: (raw.type || 'system') as 'order' | 'payment' | 'system',
      orderId: (raw.orderId as string | null) ?? null,
      isRead: Boolean(raw.isRead),
      createdAt: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
    };
  }

  async createNotification(params: {
    vendorId: string;
    title: string;
    message: string;
    type?: 'order' | 'payment' | 'system';
    orderId?: string;
  }): Promise<VendorNotificationRecord> {
    const type = params.type || 'system';
    try {
      const row = await prisma.vendorNotification.create({
        data: {
          vendorId: params.vendorId,
          title: params.title,
          message: params.message,
          type,
          orderId: params.orderId || null,
        },
      });
      return this.mapRow(row);
    } catch {
      const store = VendorDiskStore.loadRecord<VendorNotificationRecord[]>(NOTIF_FILE);
      const record: VendorNotificationRecord = {
        id: `vnotif_${Date.now()}`,
        vendorId: params.vendorId,
        title: params.title,
        message: params.message,
        type,
        orderId: params.orderId || null,
        isRead: false,
        createdAt: new Date().toISOString(),
      };
      store[params.vendorId] = [record, ...(store[params.vendorId] || [])];
      VendorDiskStore.saveRecord(NOTIF_FILE, store);
      return record;
    }
  }

  async getNotifications(
    vendorId: string,
    type?: string
  ): Promise<{ items: VendorNotificationRecord[]; unreadCount: number }> {
    const normalizedType = type && type.toLowerCase() !== 'all' ? type.toLowerCase() : undefined;

    try {
      const rows = await prisma.vendorNotification.findMany({
        where: {
          vendorId,
          ...(normalizedType ? { type: normalizedType } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      const unreadCount = await prisma.vendorNotification.count({
        where: { vendorId, isRead: false },
      });
      return { items: rows.map((r) => this.mapRow(r)), unreadCount };
    } catch {
      const store = VendorDiskStore.loadRecord<VendorNotificationRecord[]>(NOTIF_FILE);
      const all = store[vendorId] || [];
      const unreadCount = all.filter((n) => !n.isRead).length;
      const items = normalizedType ? all.filter((n) => n.type === normalizedType) : all;
      return { items, unreadCount };
    }
  }

  async markAsRead(vendorId: string, notificationId: string): Promise<{ updated: boolean }> {
    try {
      await prisma.vendorNotification.updateMany({
        where: { id: notificationId, vendorId },
        data: { isRead: true },
      });
      return { updated: true };
    } catch {
      const store = VendorDiskStore.loadRecord<VendorNotificationRecord[]>(NOTIF_FILE);
      const list = store[vendorId] || [];
      const target = list.find((n) => n.id === notificationId);
      if (target) {
        target.isRead = true;
        VendorDiskStore.saveRecord(NOTIF_FILE, store);
        return { updated: true };
      }
      return { updated: false };
    }
  }

  async markAllRead(vendorId: string): Promise<{ updated: boolean }> {
    try {
      await prisma.vendorNotification.updateMany({
        where: { vendorId, isRead: false },
        data: { isRead: true },
      });
      return { updated: true };
    } catch {
      const store = VendorDiskStore.loadRecord<VendorNotificationRecord[]>(NOTIF_FILE);
      const list = store[vendorId] || [];
      for (const n of list) n.isRead = true;
      store[vendorId] = list;
      VendorDiskStore.saveRecord(NOTIF_FILE, store);
      return { updated: true };
    }
  }
}
