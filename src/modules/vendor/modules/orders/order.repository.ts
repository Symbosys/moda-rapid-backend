import { prisma } from '../../../../config/database';
import { OrderStatusEnum } from '@prisma/client';

export class VendorOrderRepository {
  async findByStoreId(storeId: string, status?: string) {
    return prisma.order.findMany({
      where: {
        storeId,
        ...(status ? { orderStatus: status as OrderStatusEnum } : {}),
      },
      include: {
        items: true,
        deliveryAddress: true,
        store: {
          select: {
            id: true,
            name: true,
          },
        },
        user: {
          select: {
            id: true,
            fullName: true,
            phoneNumber: true,
          },
        },
      },
      orderBy: { placedAt: 'desc' },
    });
  }

  async findByStoreIds(storeIds: string[], status?: string) {
    if (storeIds.length === 0) return [];
    return prisma.order.findMany({
      where: {
        storeId: { in: storeIds },
        ...(status ? { orderStatus: status as OrderStatusEnum } : {}),
      },
      include: {
        items: true,
        deliveryAddress: true,
        store: {
          select: {
            id: true,
            name: true,
          },
        },
        user: {
          select: {
            id: true,
            fullName: true,
            phoneNumber: true,
          },
        },
      },
      orderBy: { placedAt: 'desc' },
    });
  }

  async findById(orderId: string, storeIds?: string | string[]) {
    const storeFilter = Array.isArray(storeIds)
      ? storeIds.length > 0
        ? { storeId: { in: storeIds } }
        : {}
      : storeIds
      ? { storeId: storeIds }
      : {};

    return prisma.order.findFirst({
      where: {
        id: orderId,
        ...storeFilter,
      },
      include: {
        items: true,
        deliveryAddress: true,
        store: {
          select: {
            id: true,
            name: true,
          },
        },
        user: true,
      },
    });
  }

  async updateStatus(orderId: string, status: OrderStatusEnum) {
    return prisma.order.update({
      where: { id: orderId },
      data: { orderStatus: status },
      include: {
        items: true,
        deliveryAddress: true,
        store: {
          select: {
            id: true,
            name: true,
          },
        },
        user: {
          select: {
            id: true,
            fullName: true,
            phoneNumber: true,
          },
        },
      },
    });
  }
}
