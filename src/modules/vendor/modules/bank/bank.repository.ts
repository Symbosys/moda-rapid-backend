import { prisma } from '../../../../config/database';
import { VendorDiskStore } from '../../utils/vendor-disk-store';
import { AddVendorBankInput, UpdateVendorBankInput } from './bank.validator';

export interface VendorBankRecord {
  id: string;
  vendorId: string;
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  maskedAccountNumber: string;
  ifscCode: string;
  branchName?: string | null;
  accountType: string;
  signatureUrl?: string | null;
  isVerified: boolean;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

const BANK_FILE = 'vendor_bank_accounts.json';

function maskAccountNumber(num: string): string {
  const clean = num.trim();
  const last4 = clean.length >= 4 ? clean.slice(-4) : clean;
  return `•••• •••• ${last4}`;
}

export class VendorBankRepository {
  private mapRecord(raw: Record<string, unknown>): VendorBankRecord {
    const accountNumber = String(raw.accountNumber || '');
    return {
      id: String(raw.id),
      vendorId: String(raw.vendorId),
      accountHolderName: String(raw.accountHolderName),
      bankName: String(raw.bankName),
      accountNumber,
      maskedAccountNumber: maskAccountNumber(accountNumber),
      ifscCode: String(raw.ifscCode),
      branchName: (raw.branchName as string | null) ?? null,
      accountType: String(raw.accountType || 'SAVINGS'),
      signatureUrl: (raw.signatureUrl as string | null) ?? null,
      isVerified: Boolean(raw.isVerified),
      isPrimary: Boolean(raw.isPrimary),
      createdAt: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      updatedAt: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : String(raw.updatedAt),
    };
  }

  async listByVendorId(vendorId: string): Promise<VendorBankRecord[]> {
    try {
      const rows = await prisma.vendorBankAccount.findMany({
        where: { vendorId },
        orderBy: [{ isPrimary: 'desc' }, { updatedAt: 'desc' }],
      });
      if (rows.length > 0) {
        return rows.map((r) => this.mapRecord(r));
      }
    } catch {
      // Fall back to local cache
    }

    const store = VendorDiskStore.loadRecord<VendorBankRecord[]>(BANK_FILE);
    return store[vendorId] || [];
  }

  async findPrimaryByVendorId(vendorId: string): Promise<VendorBankRecord | null> {
    const list = await this.listByVendorId(vendorId);
    return list.find((b) => b.isPrimary) || list[0] || null;
  }

  async upsertPrimary(vendorId: string, input: AddVendorBankInput): Promise<VendorBankRecord> {
    const normalizedType = input.accountType.toUpperCase().includes('CURRENT') ? 'CURRENT' : 'SAVINGS';

    let saved: VendorBankRecord | null = null;
    try {
      if (input.isPrimary !== false) {
        await prisma.vendorBankAccount.updateMany({
          where: { vendorId },
          data: { isPrimary: false },
        });
      }

      const existing = await prisma.vendorBankAccount.findFirst({
        where: { vendorId, accountNumber: input.accountNumber },
      });

      const row = existing
        ? await prisma.vendorBankAccount.update({
            where: { id: existing.id },
            data: {
              accountHolderName: input.accountHolderName,
              bankName: input.bankName,
              ifscCode: input.ifscCode,
              branchName: input.branchName || null,
              accountType: normalizedType,
              signatureUrl: input.signatureUrl || existing.signatureUrl,
              isPrimary: input.isPrimary !== false,
            },
          })
        : await prisma.vendorBankAccount.create({
            data: {
              vendorId,
              accountHolderName: input.accountHolderName,
              bankName: input.bankName,
              accountNumber: input.accountNumber,
              ifscCode: input.ifscCode,
              branchName: input.branchName || null,
              accountType: normalizedType,
              signatureUrl: input.signatureUrl || null,
              isVerified: false,
              isPrimary: input.isPrimary !== false,
            },
          });

      saved = this.mapRecord(row);
    } catch {
      const store = VendorDiskStore.loadRecord<VendorBankRecord[]>(BANK_FILE);
      const list = store[vendorId] || [];
      const now = new Date().toISOString();
      const idx = list.findIndex((b) => b.accountNumber === input.accountNumber);

      if (input.isPrimary !== false) {
        for (const item of list) {
          item.isPrimary = false;
        }
      }

      saved = {
        id: idx >= 0 ? list[idx].id : `bank_${Date.now()}`,
        vendorId,
        accountHolderName: input.accountHolderName,
        bankName: input.bankName,
        accountNumber: input.accountNumber,
        maskedAccountNumber: maskAccountNumber(input.accountNumber),
        ifscCode: input.ifscCode,
        branchName: input.branchName || null,
        accountType: normalizedType,
        signatureUrl: input.signatureUrl || (idx >= 0 ? list[idx].signatureUrl : null),
        isVerified: idx >= 0 ? list[idx].isVerified : false,
        isPrimary: input.isPrimary !== false,
        createdAt: idx >= 0 ? list[idx].createdAt : now,
        updatedAt: now,
      };

      if (idx >= 0) {
        list[idx] = saved;
      } else {
        list.unshift(saved);
      }
      store[vendorId] = list;
      VendorDiskStore.saveRecord(BANK_FILE, store);
    }

    // Mirror to disk cache as well so offline/reload lookups stay consistent
    const store = VendorDiskStore.loadRecord<VendorBankRecord[]>(BANK_FILE);
    const list = (store[vendorId] || []).filter((b) => b.id !== saved!.id);
    if (saved.isPrimary) {
      for (const item of list) item.isPrimary = false;
    }
    store[vendorId] = [saved, ...list];
    VendorDiskStore.saveRecord(BANK_FILE, store);

    return saved;
  }

  async updateBank(
    vendorId: string,
    bankId: string,
    input: UpdateVendorBankInput
  ): Promise<VendorBankRecord | null> {
    const normalizedType = input.accountType
      ? input.accountType.toUpperCase().includes('CURRENT')
        ? 'CURRENT'
        : 'SAVINGS'
      : undefined;

    try {
      const existing = await prisma.vendorBankAccount.findFirst({
        where: { id: bankId, vendorId },
      });
      if (!existing) return null;

      if (input.isPrimary === true) {
        await prisma.vendorBankAccount.updateMany({
          where: { vendorId },
          data: { isPrimary: false },
        });
      }

      const row = await prisma.vendorBankAccount.update({
        where: { id: bankId },
        data: {
          ...(input.accountHolderName ? { accountHolderName: input.accountHolderName } : {}),
          ...(input.bankName ? { bankName: input.bankName } : {}),
          ...(input.accountNumber ? { accountNumber: input.accountNumber } : {}),
          ...(input.ifscCode ? { ifscCode: input.ifscCode } : {}),
          ...(input.branchName !== undefined ? { branchName: input.branchName } : {}),
          ...(normalizedType ? { accountType: normalizedType } : {}),
          ...(input.signatureUrl !== undefined ? { signatureUrl: input.signatureUrl } : {}),
          ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
        },
      });
      return this.mapRecord(row);
    } catch {
      const store = VendorDiskStore.loadRecord<VendorBankRecord[]>(BANK_FILE);
      const list = store[vendorId] || [];
      const idx = list.findIndex((b) => b.id === bankId);
      if (idx < 0) return null;

      if (input.isPrimary === true) {
        for (const item of list) item.isPrimary = false;
      }

      const updated: VendorBankRecord = {
        ...list[idx],
        ...(input.accountHolderName ? { accountHolderName: input.accountHolderName } : {}),
        ...(input.bankName ? { bankName: input.bankName } : {}),
        ...(input.accountNumber
          ? {
              accountNumber: input.accountNumber,
              maskedAccountNumber: maskAccountNumber(input.accountNumber),
            }
          : {}),
        ...(input.ifscCode ? { ifscCode: input.ifscCode } : {}),
        ...(input.branchName !== undefined ? { branchName: input.branchName } : {}),
        ...(normalizedType ? { accountType: normalizedType } : {}),
        ...(input.signatureUrl !== undefined ? { signatureUrl: input.signatureUrl } : {}),
        ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
        updatedAt: new Date().toISOString(),
      };
      list[idx] = updated;
      store[vendorId] = list;
      VendorDiskStore.saveRecord(BANK_FILE, store);
      return updated;
    }
  }
}
