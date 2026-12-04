import { VendorWalletTxnStatus, VendorWalletTxnType } from '@prisma/client';
import { prisma } from '../../../../config/database';
import { VendorDiskStore } from '../../utils/vendor-disk-store';

export type WalletTxnType = 'EARNING' | 'WITHDRAWAL' | 'SETTLEMENT' | 'REFUND';
export type WalletTxnStatus = 'PENDING' | 'COMPLETED' | 'SETTLED' | 'FAILED';

export interface VendorWalletRecord {
  id: string;
  vendorId: string;
  availableBalance: number;
  pendingSettlements: number;
  totalSettled: number;
  todayEarnings: number;
  createdAt: string;
  updatedAt: string;
}

export interface VendorWalletTxnRecord {
  id: string;
  walletId: string;
  vendorId: string;
  orderId?: string | null;
  type: WalletTxnType;
  status: WalletTxnStatus;
  title: string;
  subtitle?: string | null;
  amount: number;
  isCredit: boolean;
  referenceNumber?: string | null;
  createdAt: string;
}

const WALLETS_FILE = 'vendor_wallets.json';
const TXNS_FILE = 'vendor_wallet_transactions.json';

export class VendorWalletRepository {
  private mapWallet(raw: Record<string, unknown>): VendorWalletRecord {
    return {
      id: String(raw.id),
      vendorId: String(raw.vendorId),
      availableBalance: Number(raw.availableBalance || 0),
      pendingSettlements: Number(raw.pendingSettlements || 0),
      totalSettled: Number(raw.totalSettled || 0),
      todayEarnings: Number(raw.todayEarnings || 0),
      createdAt: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      updatedAt: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : String(raw.updatedAt),
    };
  }

  private mapTxn(raw: Record<string, unknown>): VendorWalletTxnRecord {
    return {
      id: String(raw.id),
      walletId: String(raw.walletId),
      vendorId: String(raw.vendorId),
      orderId: (raw.orderId as string | null) ?? null,
      type: raw.type as WalletTxnType,
      status: raw.status as WalletTxnStatus,
      title: String(raw.title),
      subtitle: (raw.subtitle as string | null) ?? null,
      amount: Number(raw.amount || 0),
      isCredit: Boolean(raw.isCredit),
      referenceNumber: (raw.referenceNumber as string | null) ?? null,
      createdAt: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
    };
  }

  async getOrCreateWallet(vendorId: string): Promise<VendorWalletRecord> {
    try {
      let row = await prisma.vendorWallet.findUnique({ where: { vendorId } });
      if (!row) {
        row = await prisma.vendorWallet.create({ data: { vendorId } });
      }
      return this.mapWallet(row);
    } catch {
      const store = VendorDiskStore.loadRecord<VendorWalletRecord>(WALLETS_FILE);
      if (store[vendorId]) return store[vendorId];

      const now = new Date().toISOString();
      const created: VendorWalletRecord = {
        id: `wal_${Date.now()}`,
        vendorId,
        availableBalance: 0,
        pendingSettlements: 0,
        totalSettled: 0,
        todayEarnings: 0,
        createdAt: now,
        updatedAt: now,
      };
      store[vendorId] = created;
      VendorDiskStore.saveRecord(WALLETS_FILE, store);
      return created;
    }
  }

  async getTransactions(
    vendorId: string,
    type?: string,
    page = 1,
    limit = 20
  ): Promise<{ items: VendorWalletTxnRecord[]; total: number }> {
    const normalizedType = type && type !== 'ALL' ? type : undefined;

    try {
      const where = {
        vendorId,
        ...(normalizedType ? { type: normalizedType as VendorWalletTxnType } : {}),
      };
      const [rows, total] = await Promise.all([
        prisma.vendorWalletTransaction.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.vendorWalletTransaction.count({ where }),
      ]);
      return { items: rows.map((r) => this.mapTxn(r)), total };
    } catch {
      const store = VendorDiskStore.loadRecord<VendorWalletTxnRecord[]>(TXNS_FILE);
      let list = store[vendorId] || [];
      if (normalizedType) {
        list = list.filter((t) => t.type === normalizedType);
      }
      const total = list.length;
      const offset = (page - 1) * limit;
      return { items: list.slice(offset, offset + limit), total };
    }
  }

  async recordTransaction(params: {
    vendorId: string;
    walletId: string;
    type: WalletTxnType;
    status: WalletTxnStatus;
    title: string;
    subtitle?: string;
    amount: number;
    isCredit: boolean;
    orderId?: string;
    referenceNumber?: string;
    balanceDelta: number;
    todayEarningsDelta?: number;
    totalSettledDelta?: number;
  }): Promise<{ wallet: VendorWalletRecord; transaction: VendorWalletTxnRecord }> {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const wallet = await tx.vendorWallet.update({
          where: { id: params.walletId },
          data: {
            availableBalance: { increment: params.balanceDelta },
            ...(params.todayEarningsDelta
              ? { todayEarnings: { increment: params.todayEarningsDelta } }
              : {}),
            ...(params.totalSettledDelta
              ? { totalSettled: { increment: params.totalSettledDelta } }
              : {}),
          },
        });

        const txn = await tx.vendorWalletTransaction.create({
          data: {
            walletId: params.walletId,
            vendorId: params.vendorId,
            orderId: params.orderId || null,
            type: params.type as VendorWalletTxnType,
            status: params.status as VendorWalletTxnStatus,
            title: params.title,
            subtitle: params.subtitle || null,
            amount: params.amount,
            isCredit: params.isCredit,
            referenceNumber: params.referenceNumber || null,
          },
        });

        return {
          wallet: this.mapWallet(wallet),
          transaction: this.mapTxn(txn),
        };
      });
      return result;
    } catch {
      const wStore = VendorDiskStore.loadRecord<VendorWalletRecord>(WALLETS_FILE);
      const tStore = VendorDiskStore.loadRecord<VendorWalletTxnRecord[]>(TXNS_FILE);

      const wallet = wStore[params.vendorId] || (await this.getOrCreateWallet(params.vendorId));
      wallet.availableBalance = Number((wallet.availableBalance + params.balanceDelta).toFixed(2));
      if (params.todayEarningsDelta) {
        wallet.todayEarnings = Number((wallet.todayEarnings + params.todayEarningsDelta).toFixed(2));
      }
      if (params.totalSettledDelta) {
        wallet.totalSettled = Number((wallet.totalSettled + params.totalSettledDelta).toFixed(2));
      }
      wallet.updatedAt = new Date().toISOString();
      wStore[params.vendorId] = wallet;
      VendorDiskStore.saveRecord(WALLETS_FILE, wStore);

      const txn: VendorWalletTxnRecord = {
        id: `TXN-${Date.now().toString().slice(-6)}`,
        walletId: wallet.id,
        vendorId: params.vendorId,
        orderId: params.orderId || null,
        type: params.type,
        status: params.status,
        title: params.title,
        subtitle: params.subtitle || null,
        amount: Number(params.amount.toFixed(2)),
        isCredit: params.isCredit,
        referenceNumber: params.referenceNumber || null,
        createdAt: new Date().toISOString(),
      };
      tStore[params.vendorId] = [txn, ...(tStore[params.vendorId] || [])];
      VendorDiskStore.saveRecord(TXNS_FILE, tStore);

      return { wallet, transaction: txn };
    }
  }
}
