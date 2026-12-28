import { prisma } from '../../../../config/database';
import { NotFoundError } from '../../../../common/errors/app-error';

export class AdminUsersService {
  async listUsers(params: { search?: string; page: number; limit: number }) {
    const skip = (params.page - 1) * params.limit;
    const where = {
      role: 'CUSTOMER' as const,
      ...(params.search
        ? {
            OR: [
              { fullName: { contains: params.search, mode: 'insensitive' as const } },
              { email: { contains: params.search, mode: 'insensitive' as const } },
              { phoneNumber: { contains: params.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: params.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { orders: true } },
        },
      }),
      prisma.user.count({ where }),
    ]);

    return {
      users: users.map((u) => ({
        id: u.id,
        name: u.fullName || 'ModaRappid Customer',
        email: u.email || '—',
        mobile: u.phoneNumber,
        createdAt: u.createdAt.toISOString(),
        totalOrders: u._count.orders,
        walletBalance: 0,
        status: u.isActive ? 'ACTIVE' : 'BLOCKED',
      })),
      total,
      page: params.page,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    };
  }

  async getUserById(id: string) {
    const user = await prisma.user.findUnique({
      where: { id },
      include: {
        addresses: { orderBy: { isDefault: 'desc' } },
        orders: {
          take: 20,
          orderBy: { placedAt: 'desc' },
          include: { store: { select: { id: true, name: true } } },
        },
        notifications: { take: 15, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    const defaultAddr = user.addresses.find((a) => a.isDefault) || user.addresses[0];

    return {
      id: user.id,
      name: user.fullName || 'ModaRappid Customer',
      email: user.email || '—',
      mobile: user.phoneNumber,
      createdAt: user.createdAt.toISOString(),
      totalOrders: user.orders.length,
      walletBalance: 0,
      status: user.isActive ? 'ACTIVE' : 'BLOCKED',
      latitude: defaultAddr?.latitude ?? 0,
      longitude: defaultAddr?.longitude ?? 0,
      addresses: user.addresses.map((a) => ({
        id: a.id,
        label: a.tag,
        fullAddress: [a.houseNo, a.area, a.landmark].filter(Boolean).join(', '),
        city: a.city,
        pincode: a.pincode,
        isDefault: a.isDefault,
      })),
      orders: user.orders.map((o) => ({
        id: o.id,
        orderNumber: o.id,
        storeName: o.store.name,
        subtotal: Number(o.totalAmount),
        orderStatus: o.orderStatus,
        createdAt: o.placedAt.toISOString(),
      })),
      notifications: user.notifications.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.message,
        createdAt: n.createdAt.toISOString(),
      })),
      walletTransactions: [],
      reviews: [],
    };
  }

  async updateUserStatus(id: string, isActive: boolean) {
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('User not found');
    }
    const updated = await prisma.user.update({
      where: { id },
      data: { isActive },
    });
    return {
      id: updated.id,
      status: updated.isActive ? 'ACTIVE' : 'BLOCKED',
    };
  }

  async deleteUser(id: string) {
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('User not found');
    }
    await prisma.$transaction(async (tx) => {
      const orders = await tx.order.findMany({ where: { userId: id }, select: { id: true } });
      const orderIds = orders.map((o) => o.id);
      if (orderIds.length > 0) {
        await tx.order.deleteMany({ where: { id: { in: orderIds } } });
      }
      await tx.address.deleteMany({ where: { userId: id } });
      await tx.cart.deleteMany({ where: { userId: id } });
      await tx.wishlist.deleteMany({ where: { userId: id } });
      await tx.notification.deleteMany({ where: { userId: id } });
      await tx.otpSession.deleteMany({ where: { userId: id } });
      await tx.user.delete({ where: { id } });
    });
    return { deletedId: id };
  }
}
