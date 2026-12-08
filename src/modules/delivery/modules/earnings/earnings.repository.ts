import {
  DeliveryWallet,
  DeliveryWalletTransaction,
  DeliveryWalletTxnStatus,
  DeliveryWalletTxnType,
} from '@prisma/client';
import { prisma } from '../../../../config/database';
import { BadRequestError } from '../../../../common/errors/app-error';

export interface EarningsPeriodTotals {
  walletBalance: number;
  todayEarnings: number;
  weekEarnings: number;
  monthEarnings: number;
  todayTrips: number;
  weekTrips: number;
  monthTrips: number;
  dailyBars: number[];
}

export class DeliveryEarningsRepository {
  async getOrCreateWallet(partnerId: string): Promise<DeliveryWallet> {
    return prisma.deliveryWallet.upsert({
      where: { partnerId },
      create: { partnerId },
      update: {},
    });
  }

  async listTransactions(
    partnerId: string,
    page = 1,
    limit = 25
  ): Promise<DeliveryWalletTransaction[]> {
    return prisma.deliveryWalletTransaction.findMany({
      where: { partnerId },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  async getEarningsAnalytics(partnerId: string): Promise<EarningsPeriodTotals> {
    const wallet = await this.getOrCreateWallet(partnerId);
    const now = new Date();

    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    // ISO week start (Monday 00:00:00)
    const dayOfWeek = now.getDay(); // 0=Sun..6=Sat
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const startOfWeek = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - diffToMonday
    );

    const [
      todayTxns,
      weekTxns,
      monthTxns,
      todayTrips,
      weekTrips,
      monthTrips,
    ] = await Promise.all([
      prisma.deliveryWalletTransaction.findMany({
        where: { partnerId, isCredit: true, createdAt: { gte: startOfToday } },
        select: { amount: true },
      }),
      prisma.deliveryWalletTransaction.findMany({
        where: { partnerId, isCredit: true, createdAt: { gte: startOfWeek } },
        select: { amount: true, createdAt: true },
      }),
      prisma.deliveryWalletTransaction.aggregate({
        where: { partnerId, isCredit: true, createdAt: { gte: startOfMonth } },
        _sum: { amount: true },
      }),
      prisma.orderAssignment.count({
        where: { deliveryPartnerId: partnerId, deliveredAt: { gte: startOfToday } },
      }),
      prisma.orderAssignment.count({
        where: { deliveryPartnerId: partnerId, deliveredAt: { gte: startOfWeek } },
      }),
      prisma.orderAssignment.count({
        where: { deliveryPartnerId: partnerId, deliveredAt: { gte: startOfMonth } },
      }),
    ]);

    const dailyBars = [0, 0, 0, 0, 0, 0, 0]; // Mon..Sun
    let weekSum = 0;
    for (const txn of weekTxns) {
      const amt = Number(txn.amount);
      weekSum += amt;
      const d = txn.createdAt.getDay();
      const idx = d === 0 ? 6 : d - 1;
      dailyBars[idx] += amt;
    }

    const todaySum = todayTxns.reduce((acc, t) => acc + Number(t.amount), 0);
    const monthSum = Number(monthTxns._sum.amount ?? 0);

    return {
      walletBalance: Number(wallet.availableBalance),
      todayEarnings: todaySum > 0 ? todaySum : Number(wallet.todayEarnings),
      weekEarnings: weekSum,
      monthEarnings: monthSum > 0 ? monthSum : Number(wallet.totalEarned),
      todayTrips,
      weekTrips,
      monthTrips,
      dailyBars: dailyBars.map((v) => Math.round(v * 100) / 100),
    };
  }

  async withdrawAtomic(
    partnerId: string,
    amount: number,
    method: string
  ): Promise<{
    wallet: DeliveryWallet;
    transaction: DeliveryWalletTransaction;
  }> {
    return prisma.$transaction(async (tx) => {
      await tx.deliveryWallet.upsert({
        where: { partnerId },
        create: { partnerId },
        update: {},
      });

      const updated = await tx.deliveryWallet.updateMany({
        where: {
          partnerId,
          availableBalance: { gte: amount },
        },
        data: {
          availableBalance: { decrement: amount },
          totalWithdrawn: { increment: amount },
        },
      });

      if (updated.count === 0) {
        throw new BadRequestError('Insufficient wallet balance for withdrawal');
      }

      const wallet = await tx.deliveryWallet.findUniqueOrThrow({
        where: { partnerId },
      });

      const refNum = `WD-${Date.now()}`;
      const transaction = await tx.deliveryWalletTransaction.create({
        data: {
          walletId: wallet.id,
          partnerId,
          type: DeliveryWalletTxnType.WITHDRAWAL,
          status: DeliveryWalletTxnStatus.COMPLETED,
          title: 'Payout Withdrawal',
          subtitle: method,
          amount,
          isCredit: false,
          referenceNumber: refNum,
        },
      });

      await tx.deliveryNotification.create({
        data: {
          partnerId,
          title: 'Payout Withdrawal Processed',
          message: `₹${amount.toFixed(0)} withdrawal requested via ${method}.`,
          category: 'payout',
        },
      });

      return { wallet, transaction };
    });
  }
}
