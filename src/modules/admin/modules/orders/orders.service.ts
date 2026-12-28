import { OrderStatusEnum } from '@prisma/client';
import { prisma } from '../../../../config/database';
import { NotFoundError } from '../../../../common/errors/app-error';

export class AdminOrdersService {
  async listOrders(params: {
    page: number;
    limit: number;
    search?: string;
    status?: string;
    paymentStatus?: string;
    dateFilter?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const skip = (params.page - 1) * params.limit;

    let dateCondition: { gte: Date } | undefined;
    const now = new Date();
    if (params.dateFilter === 'today') {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      dateCondition = { gte: start };
    } else if (params.dateFilter === '7days') {
      const start = new Date(now);
      start.setDate(now.getDate() - 7);
      dateCondition = { gte: start };
    } else if (params.dateFilter === '30days') {
      const start = new Date(now);
      start.setDate(now.getDate() - 30);
      dateCondition = { gte: start };
    }

    const where: Record<string, unknown> = {};
    if (params.status && params.status !== 'all') {
      where.orderStatus = params.status as OrderStatusEnum;
    }
    if (params.paymentStatus && params.paymentStatus !== 'all') {
      if (params.paymentStatus === 'PAID') where.isPaid = true;
      if (params.paymentStatus === 'PENDING') where.isPaid = false;
    }
    if (dateCondition) {
      where.placedAt = dateCondition;
    }
    if (params.search) {
      where.OR = [
        { id: { contains: params.search, mode: 'insensitive' } },
        { user: { fullName: { contains: params.search, mode: 'insensitive' } } },
        { store: { name: { contains: params.search, mode: 'insensitive' } } },
      ];
    }

    const [orders, totalOrders] = await Promise.all([
      prisma.order.findMany({
        where,
        skip,
        take: params.limit,
        orderBy: { placedAt: params.sortOrder === 'asc' ? 'asc' : 'desc' },
        include: {
          user: { select: { id: true, fullName: true, phoneNumber: true, email: true } },
          store: { select: { id: true, name: true, phone: true, city: true } },
          items: true,
        },
      }),
      prisma.order.count({ where }),
    ]);

    return {
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.id,
        createdAt: o.placedAt.toISOString(),
        orderStatus: o.orderStatus,
        paymentStatus: o.isPaid ? 'PAID' : 'PENDING',
        paymentMethod: o.paymentMethod,
        itemTotal: Number(o.subtotal),
        deliveryFee: Number(o.deliveryFee),
        platformFee: Number(o.platformFee),
        packingFee: 0,
        discountAmount: Number(o.discount),
        subtotal: Number(o.totalAmount),
        paidAmount: o.isPaid ? Number(o.totalAmount) : 0,
        user: {
          id: o.user.id,
          name: o.user.fullName || o.user.phoneNumber,
          mobile: o.user.phoneNumber,
          email: o.user.email || '—',
        },
        vendor: {
          id: o.store.id,
          shopName: o.store.name,
          mobile: o.store.phone,
          city: o.store.city,
        },
        items: o.items.map((item) => ({
          id: item.id,
          productName: item.productName,
          size: item.size,
          color: item.color,
          quantity: item.quantity,
          price: Number(item.unitPrice),
        })),
      })),
      totalOrders,
      totalPages: Math.max(1, Math.ceil(totalOrders / params.limit)),
    };
  }

  async getOrderById(id: string) {
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, fullName: true, phoneNumber: true, email: true } },
        store: { select: { id: true, name: true, phone: true, city: true } },
        deliveryAddress: true,
        items: true,
        assignment: {
          include: { partner: { select: { name: true, phone: true, vehicleNumber: true } } },
        },
      },
    });

    if (!order) {
      throw new NotFoundError('Order not found');
    }

    const tracking: { status: string; message: string; timestamp: string }[] = [
      {
        status: 'ORDER_PLACED',
        message: 'Order placed by customer',
        timestamp: order.placedAt.toISOString(),
      },
    ];
    if (order.orderStatus !== 'ORDER_PLACED') {
      tracking.push({
        status: order.orderStatus,
        message: `Current status: ${order.orderStatus.replace(/_/g, ' ')}`,
        timestamp: order.updatedAt.toISOString(),
      });
    }

    return {
      id: order.id,
      orderNumber: order.id,
      createdAt: order.placedAt.toISOString(),
      orderStatus: order.orderStatus,
      paymentStatus: order.isPaid ? 'PAID' : 'PENDING',
      paymentMethod: order.paymentMethod,
      itemTotal: Number(order.subtotal),
      deliveryFee: Number(order.deliveryFee),
      platformFee: Number(order.platformFee),
      packingFee: 0,
      discountAmount: Number(order.discount),
      subtotal: Number(order.totalAmount),
      paidAmount: order.isPaid ? Number(order.totalAmount) : 0,
      user: {
        id: order.user.id,
        name: order.user.fullName || order.user.phoneNumber,
        mobile: order.user.phoneNumber,
        email: order.user.email || '—',
      },
      address: {
        fullAddress: [
          order.deliveryAddress.houseNo,
          order.deliveryAddress.area,
          order.deliveryAddress.landmark,
        ]
          .filter(Boolean)
          .join(', '),
        city: order.deliveryAddress.city,
        pincode: order.deliveryAddress.pincode,
      },
      vendor: {
        id: order.store.id,
        shopName: order.store.name,
        mobile: order.store.phone,
        city: order.store.city,
      },
      deliveryPartner: order.assignment?.partner
        ? {
            name: order.assignment.partner.name,
            mobile: order.assignment.partner.phone,
            vehicleNumber: order.assignment.partner.vehicleNumber,
          }
        : undefined,
      items: order.items.map((item) => ({
        id: item.id,
        productName: item.productName,
        size: item.size,
        color: item.color,
        quantity: item.quantity,
        price: Number(item.unitPrice),
      })),
      tracking,
    };
  }
}
