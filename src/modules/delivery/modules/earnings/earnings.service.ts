import { DeliveryWalletTransaction } from '@prisma/client';
import { NotFoundError } from '../../../../common/errors/app-error';
import { DeliveryRepository } from '../../delivery.repository';
import { DeliveryEarningsRepository } from './earnings.repository';
import {
  DeliveryTransactionsQueryInput,
  WithdrawDeliveryEarningsInput,
} from './earnings.validator';

export interface PayoutTransactionDto {
  id: string;
  title: string;
  subtitle: string;
  amount: number;
  isCredit: boolean;
  timeLabel: string;
  createdAt: string;
}

export class DeliveryEarningsService {
  constructor(
    private readonly earningsRepo: DeliveryEarningsRepository = new DeliveryEarningsRepository(),
    private readonly deliveryRepo: DeliveryRepository = new DeliveryRepository()
  ) {}

  private formatTimeLabel(date: Date): string {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    if (diffMs >= 0 && diffMs < 60 * 1000) {
      return 'Just now';
    }

    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
    const timePart = date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });

    if (date >= startOfToday) {
      return `Today, ${timePart}`;
    }
    if (date >= startOfYesterday) {
      return `Yesterday, ${timePart}`;
    }
    const dayPart = date.toLocaleDateString('en-US', {
      day: '2-digit',
      month: 'short',
    });
    return `${dayPart}, ${timePart}`;
  }

  private toTransactionDto(txn: DeliveryWalletTransaction): PayoutTransactionDto {
    const createdAtDate =
      txn.createdAt instanceof Date ? txn.createdAt : new Date(String(txn.createdAt));
    return {
      id: txn.id,
      title: txn.title,
      subtitle: txn.subtitle ?? '',
      amount: Number(txn.amount),
      isCredit: txn.isCredit,
      timeLabel: this.formatTimeLabel(createdAtDate),
      createdAt: createdAtDate.toISOString(),
    };
  }

  async getEarningsSummary(partnerId: string) {
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner account not found');
    }

    const [analytics, transactions] = await Promise.all([
      this.earningsRepo.getEarningsAnalytics(partnerId),
      this.earningsRepo.listTransactions(partnerId, 1, 25),
    ]);

    return {
      ...analytics,
      transactions: transactions.map((t) => this.toTransactionDto(t)),
    };
  }

  async getTransactions(
    partnerId: string,
    query: DeliveryTransactionsQueryInput
  ): Promise<PayoutTransactionDto[]> {
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner account not found');
    }

    const items = await this.earningsRepo.listTransactions(
      partnerId,
      query.page,
      query.limit
    );
    return items.map((t) => this.toTransactionDto(t));
  }

  async withdraw(partnerId: string, input: WithdrawDeliveryEarningsInput) {
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner account not found');
    }

    const result = await this.earningsRepo.withdrawAtomic(
      partnerId,
      input.amount,
      input.method
    );

    return {
      walletBalance: Number(result.wallet.availableBalance),
      transaction: this.toTransactionDto(result.transaction),
    };
  }
}
