import { prisma } from '../../../../config/database';

export class AdminDashboardService {
  async getDashboardOverview() {
    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(now.getDate() - 29);
    thirtyDaysAgo.setHours(0, 0, 0, 0);

    const [
      totalUsers,
      totalVendors,
      totalOrders,
      revenueAgg,
      activeDeliveryPartners,
      pendingOrders,
      statusGroups,
      recentOrdersRaw,
      recentStoresRaw,
      ordersLast30Days,
    ] = await Promise.all([
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.store.count(),
      prisma.order.count(),
      prisma.order.aggregate({
        where: { orderStatus: { not: 'CANCELLED' } },
        _sum: { totalAmount: true },
      }),
      prisma.deliveryPartner.count({ where: { isOnline: true } }),
      prisma.order.count({
        where: {
          orderStatus: {
            in: [
              'ORDER_PLACED',
              'ORDER_ACCEPTED',
              'PREPARING_ORDER',
              'READY_FOR_PICKUP',
              'PARTNER_ASSIGNED',
              'PICKED_UP',
              'OUT_FOR_DELIVERY',
            ],
          },
        },
      }),
      prisma.order.groupBy({
        by: ['orderStatus'],
        _count: { id: true },
      }),
      prisma.order.findMany({
        take: 6,
        orderBy: { placedAt: 'desc' },
        include: {
          user: { select: { id: true, fullName: true, phoneNumber: true } },
          store: { select: { id: true, name: true } },
        },
      }),
      prisma.store.findMany({
        take: 5,
        orderBy: [{ rating: 'desc' }, { createdAt: 'desc' }],
        include: {
          vendor: { select: { approvalStatus: true } },
          _count: { select: { orders: true } },
        },
      }),
      prisma.order.findMany({
        where: { placedAt: { gte: thirtyDaysAgo }, orderStatus: { not: 'CANCELLED' } },
        select: { placedAt: true, totalAmount: true },
      }),
    ]);

    const totalRevenue = Number(revenueAgg._sum.totalAmount || 0);

    // Group 7-day trend
    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const sevenDayBuckets = new Map<string, { name: string; orders: number; revenue: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      sevenDayBuckets.set(key, { name: dayLabels[d.getDay()], orders: 0, revenue: 0 });
    }

    const weeklyBuckets = [
      { name: 'Week 1', orders: 0, revenue: 0 },
      { name: 'Week 2', orders: 0, revenue: 0 },
      { name: 'Week 3', orders: 0, revenue: 0 },
      { name: 'Week 4', orders: 0, revenue: 0 },
    ];

    for (const o of ordersLast30Days) {
      const key = o.placedAt.toISOString().slice(0, 10);
      const amt = Number(o.totalAmount || 0);
      const dayBucket = sevenDayBuckets.get(key);
      if (dayBucket) {
        dayBucket.orders += 1;
        dayBucket.revenue += amt;
      }
      const diffDays = Math.floor((now.getTime() - o.placedAt.getTime()) / (1000 * 60 * 60 * 24));
      const weekIdx = Math.min(3, Math.max(0, 3 - Math.floor(diffDays / 7)));
      weeklyBuckets[weekIdx].orders += 1;
      weeklyBuckets[weekIdx].revenue += amt;
    }

    const countByStatus = new Map<string, number>();
    for (const g of statusGroups) {
      countByStatus.set(g.orderStatus, g._count.id);
    }

    const orderStatusData = [
      {
        name: 'Delivered',
        value: countByStatus.get('DELIVERED') ?? 0,
        color: 'hsl(142, 71%, 45%)',
      },
      {
        name: 'Out for Delivery',
        value:
          (countByStatus.get('OUT_FOR_DELIVERY') ?? 0) +
          (countByStatus.get('PICKED_UP') ?? 0) +
          (countByStatus.get('PARTNER_ASSIGNED') ?? 0),
        color: 'hsl(263, 70%, 50%)',
      },
      {
        name: 'Preparing / Packing',
        value:
          (countByStatus.get('ORDER_PLACED') ?? 0) +
          (countByStatus.get('ORDER_ACCEPTED') ?? 0) +
          (countByStatus.get('PREPARING_ORDER') ?? 0) +
          (countByStatus.get('READY_FOR_PICKUP') ?? 0),
        color: 'hsl(38, 92%, 50%)',
      },
      {
        name: 'Cancelled',
        value: countByStatus.get('CANCELLED') ?? 0,
        color: 'hsl(4, 74%, 49%)',
      },
    ];

    return {
      stats: {
        totalUsers,
        totalVendors,
        totalOrders,
        totalRevenue,
        activeDeliveryPartners,
        pendingOrders,
      },
      chartData7D: Array.from(sevenDayBuckets.values()),
      chartData30D: weeklyBuckets,
      orderStatusData,
      recentOrders: recentOrdersRaw.map((o) => ({
        id: o.id,
        orderNumber: o.id,
        orderStatus: o.orderStatus,
        subtotal: Number(o.totalAmount),
        placedAt: o.placedAt.toISOString(),
        user: {
          id: o.user.id,
          name: o.user.fullName || o.user.phoneNumber,
        },
        vendor: {
          id: o.store.id,
          shopName: o.store.name,
        },
      })),
      recentStores: recentStoresRaw.map((s) => ({
        id: s.id,
        shopName: s.name,
        storeType: s.isBrandStore ? 'Brand Store' : 'Boutique',
        city: s.city,
        rating: s.rating,
        totalOrders: s._count.orders,
        status:
          s.vendor?.approvalStatus === 'VERIFIED'
            ? 'APPROVED'
            : s.vendor?.approvalStatus === 'REJECTED'
            ? 'REJECTED'
            : 'NEW',
      })),
    };
  }
}
