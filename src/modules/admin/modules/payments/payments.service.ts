import { prisma } from '../../../../config/database';

export class AdminPaymentsService {
  async getPaymentsDashboard() {
    const [
      vendorAgg,
      deliveryAgg,
      refundAgg,
      vendorWalletAgg,
      pendingVendorTxns,
      pendingDeliveryTxns,
      recentVendorTxns,
      recentDeliveryTxns,
      recentRefunds,
    ] = await Promise.all([
      prisma.vendorWalletTransaction.aggregate({
        where: { type: { in: ['SETTLEMENT', 'WITHDRAWAL'] } },
        _sum: { amount: true },
      }),
      prisma.deliveryWalletTransaction.aggregate({
        where: { type: { in: ['SETTLEMENT', 'WITHDRAWAL'] } },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: { status: 'REFUNDED' },
        _sum: { amount: true },
      }),
      prisma.vendorWallet.aggregate({
        _sum: { availableBalance: true },
      }),
      prisma.vendorWalletTransaction.count({ where: { status: 'PENDING' } }),
      prisma.deliveryWalletTransaction.count({ where: { status: 'PENDING' } }),
      prisma.vendorWalletTransaction.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: { wallet: { include: { vendor: { select: { businessName: true, fullName: true } } } } },
      }),
      prisma.deliveryWalletTransaction.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: { wallet: { include: { partner: { select: { name: true } } } } },
      }),
      prisma.payment.findMany({
        where: { status: 'REFUNDED' },
        take: 5,
        orderBy: { updatedAt: 'desc' },
        include: { order: { include: { user: { select: { fullName: true } } } } },
      }),
    ]);

    const vendorPayouts = Number(vendorAgg._sum.amount || 0);
    const deliveryPayouts = Number(deliveryAgg._sum.amount || 0);
    const refundsIssued = Number(refundAgg._sum.amount || 0);
    const walletBalance = Number(vendorWalletAgg._sum.availableBalance || 0);
    const pendingRequests = pendingVendorTxns + pendingDeliveryTxns;

    const recentActivities = [
      ...recentVendorTxns.map((t) => ({
        date: t.createdAt.toISOString().slice(0, 16).replace('T', ' '),
        type: 'Vendor Payout',
        entity: t.wallet.vendor.businessName || t.wallet.vendor.fullName || 'Vendor',
        amount: Number(t.amount),
        status: t.status === 'PENDING' ? 'pending' : t.status === 'FAILED' ? 'failed' : 'completed',
      })),
      ...recentDeliveryTxns.map((t) => ({
        date: t.createdAt.toISOString().slice(0, 16).replace('T', ' '),
        type: 'Delivery Payout',
        entity: t.wallet.partner.name || 'Rider',
        amount: Number(t.amount),
        status: t.status === 'PENDING' ? 'pending' : t.status === 'FAILED' ? 'failed' : 'completed',
      })),
      ...recentRefunds.map((r) => ({
        date: r.updatedAt.toISOString().slice(0, 16).replace('T', ' '),
        type: 'Refund',
        entity: `${r.order.user.fullName || 'Customer'} (#${r.orderId})`,
        amount: Number(r.amount),
        status: 'completed',
      })),
    ]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8);

    const totalVolume = Math.max(1, vendorPayouts + deliveryPayouts + refundsIssued);

    return {
      stats: {
        vendorPayouts,
        deliveryPayouts,
        refundsIssued,
        walletBalance,
        pendingRequests,
        todaysSettlements: vendorPayouts + deliveryPayouts,
      },
      payoutDistribution: [
        {
          name: 'Vendor Payouts',
          value: Math.round((vendorPayouts / totalVolume) * 100) || 48,
          color: 'hsl(263, 70%, 50%)',
        },
        {
          name: 'Delivery Payouts',
          value: Math.round((deliveryPayouts / totalVolume) * 100) || 30,
          color: 'hsl(258, 90%, 76%)',
        },
        {
          name: 'Refunds',
          value: Math.round((refundsIssued / totalVolume) * 100) || 12,
          color: 'hsl(38, 92%, 50%)',
        },
      ],
      recentActivities,
    };
  }
}
