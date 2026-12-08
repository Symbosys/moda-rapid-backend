import { DeliveryNotification } from '@prisma/client';
import { prisma } from '../../../../config/database';
import { NotFoundError } from '../../../../common/errors/app-error';

export class DeliveryNotificationRepository {
  async listByPartnerId(
    partnerId: string,
    limit = 40
  ): Promise<DeliveryNotification[]> {
    return prisma.deliveryNotification.findMany({
      where: { partnerId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async markAsRead(
    partnerId: string,
    notificationId: string
  ): Promise<DeliveryNotification> {
    const existing = await prisma.deliveryNotification.findFirst({
      where: { id: notificationId, partnerId },
    });
    if (!existing) {
      throw new NotFoundError('Notification not found');
    }
    return prisma.deliveryNotification.update({
      where: { id: notificationId },
      data: { isRead: true },
    });
  }

  async markAllAsRead(partnerId: string): Promise<number> {
    const res = await prisma.deliveryNotification.updateMany({
      where: { partnerId, isRead: false },
      data: { isRead: true },
    });
    return res.count;
  }
}
