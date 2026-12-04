import { BadRequestError } from '../../../../common/errors/app-error';
import { VendorBankRepository } from '../bank/bank.repository';
import { VendorNotificationService } from '../notifications/notification.service';
import { VendorWalletRepository } from './wallet.repository';
import {
  WalletStatementQueryInput,
  WalletTransactionsQueryInput,
  WithdrawFundsInput,
} from './wallet.validator';

export class VendorWalletService {
  constructor(
    private readonly walletRepo: VendorWalletRepository = new VendorWalletRepository(),
    private readonly bankRepo: VendorBankRepository = new VendorBankRepository(),
    private readonly notificationService: VendorNotificationService = new VendorNotificationService()
  ) {}

  async getWalletSummary(vendorId: string) {
    const [wallet, primaryBank, txns] = await Promise.all([
      this.walletRepo.getOrCreateWallet(vendorId),
      this.bankRepo.findPrimaryByVendorId(vendorId),
      this.walletRepo.getTransactions(vendorId, 'ALL', 1, 20),
    ]);

    return {
      ...wallet,
      linkedBank: primaryBank
        ? {
            id: primaryBank.id,
            bankName: primaryBank.bankName,
            accountHolderName: primaryBank.accountHolderName,
            maskedAccountNumber: primaryBank.maskedAccountNumber,
            ifscCode: primaryBank.ifscCode,
            isVerified: primaryBank.isVerified,
          }
        : null,
      transactions: txns.items,
    };
  }

  async getTransactions(vendorId: string, query: WalletTransactionsQueryInput) {
    return this.walletRepo.getTransactions(vendorId, query.type, query.page, query.limit);
  }

  async creditOrderEarning(vendorId: string, orderId: string, amount: number, subtitle?: string) {
    const wallet = await this.walletRepo.getOrCreateWallet(vendorId);
    const existing = await this.walletRepo.getTransactions(vendorId, 'EARNING', 1, 50);
    if (existing.items.some((t) => t.orderId === orderId)) {
      return { wallet, skippedDuplicate: true };
    }

    const res = await this.walletRepo.recordTransaction({
      vendorId,
      walletId: wallet.id,
      type: 'EARNING',
      status: 'SETTLED',
      title: `Order Payout #${orderId}`,
      subtitle: subtitle || 'Completed order settlement',
      amount,
      isCredit: true,
      orderId,
      referenceNumber: `PAY-${orderId}`,
      balanceDelta: amount,
      todayEarningsDelta: amount,
    });

    await this.notificationService.createNotification({
      vendorId,
      title: `Order #${orderId} Credited`,
      message: `₹${amount.toFixed(2)} has been added to your ModaRappid vendor wallet.`,
      type: 'payment',
      orderId,
    });

    return res;
  }

  async withdrawFunds(vendorId: string, input: WithdrawFundsInput) {
    const [wallet, banks] = await Promise.all([
      this.walletRepo.getOrCreateWallet(vendorId),
      this.bankRepo.listByVendorId(vendorId),
    ]);

    const targetBank = input.bankAccountId
      ? banks.find((b) => b.id === input.bankAccountId)
      : banks.find((b) => b.isPrimary) || banks[0];

    if (!targetBank) {
      throw new BadRequestError('Please link a bank account before requesting a withdrawal.');
    }

    if (input.amount > wallet.availableBalance) {
      throw new BadRequestError(
        `Insufficient wallet balance. Available balance is ₹${wallet.availableBalance.toFixed(2)}.`
      );
    }

    const refNo = `REF-${Date.now().toString().slice(-7)}`;
    const result = await this.walletRepo.recordTransaction({
      vendorId,
      walletId: wallet.id,
      type: 'WITHDRAWAL',
      status: 'COMPLETED',
      title: 'Withdrawal to Bank',
      subtitle: `IMPS Transfer to ${targetBank.bankName} ${targetBank.maskedAccountNumber}`,
      amount: input.amount,
      isCredit: false,
      referenceNumber: refNo,
      balanceDelta: -input.amount,
      totalSettledDelta: input.amount,
    });

    await this.notificationService.createNotification({
      vendorId,
      title: 'Withdrawal Initiated',
      message: `₹${input.amount.toFixed(2)} IMPS transfer (${refNo}) initiated to ${targetBank.bankName}.`,
      type: 'payment',
    });

    return result;
  }

  async getStatement(vendorId: string, query: WalletStatementQueryInput) {
    const { items } = await this.walletRepo.getTransactions(vendorId, 'ALL', 1, 500);
    const filtered = items.filter((txn) => {
      if (query.month) {
        return txn.createdAt.startsWith(query.month);
      }
      if (query.startDate && query.endDate) {
        const d = new Date(txn.createdAt);
        return d >= new Date(query.startDate) && d <= new Date(query.endDate);
      }
      return true;
    });

    const totalCredits = filtered
      .filter((t) => t.isCredit)
      .reduce((s, t) => s + t.amount, 0);
    const totalDebits = filtered
      .filter((t) => !t.isCredit)
      .reduce((s, t) => s + t.amount, 0);

    return {
      period: query.month || (query.startDate ? `${query.startDate}..${query.endDate}` : 'ALL'),
      totalCredits,
      totalDebits,
      count: filtered.length,
      transactions: filtered,
    };
  }
}
