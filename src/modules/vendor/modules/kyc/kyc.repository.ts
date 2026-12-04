import { VendorKycStatus } from '@prisma/client';
import { prisma } from '../../../../config/database';
import { VendorDiskStore } from '../../utils/vendor-disk-store';
import { SubmitVendorKycInput, UpdateKycStatusInput } from './kyc.validator';

export interface VendorKycRecord extends SubmitVendorKycInput {
  id: string;
  vendorId: string;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  rejectionReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

const KYC_FILE = 'vendor_kyc.json';

export class VendorKycRepository {
  private mapRow(raw: Record<string, unknown>): VendorKycRecord {
    return {
      id: String(raw.id),
      vendorId: String(raw.vendorId),
      storeId: (raw.storeId as string | undefined) ?? undefined,
      aadhaarNumber: String(raw.aadhaarNumber || ''),
      aadhaarFrontUrl: String(raw.aadhaarFrontUrl || ''),
      aadhaarBackUrl: String(raw.aadhaarBackUrl || ''),
      panNumber: String(raw.panNumber || ''),
      panDocumentUrl: String(raw.panDocumentUrl || ''),
      gstinNumber: (raw.gstinNumber as string | undefined) ?? undefined,
      gstCertificateUrl: (raw.gstCertificateUrl as string | undefined) ?? undefined,
      tradeLicenseUrl: (raw.tradeLicenseUrl as string | undefined) ?? undefined,
      cancelledChequeUrl: (raw.cancelledChequeUrl as string | undefined) ?? undefined,
      storeFrontPhotoUrl: (raw.storeFrontPhotoUrl as string | undefined) ?? undefined,
      storeInsidePhotoUrl: (raw.storeInsidePhotoUrl as string | undefined) ?? undefined,
      brandAuthorizationUrl: (raw.brandAuthorizationUrl as string | undefined) ?? undefined,
      signatureUrl: (raw.signatureUrl as string | undefined) ?? undefined,
      status: (raw.status || 'PENDING') as 'PENDING' | 'VERIFIED' | 'REJECTED',
      rejectionReason: (raw.rejectionReason as string | null) ?? null,
      createdAt: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      updatedAt: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : String(raw.updatedAt),
    };
  }

  async findByStoreId(storeId: string): Promise<VendorKycRecord | null> {
    try {
      const row = await prisma.vendorKyc.findFirst({ where: { storeId } });
      if (row) return this.mapRow(row);
    } catch {
      // Fallback
    }

    const store = VendorDiskStore.loadRecord<VendorKycRecord>(KYC_FILE);
    for (const record of Object.values(store)) {
      if (record.storeId === storeId) return record;
    }
    return null;
  }

  async findByVendorId(vendorId: string): Promise<VendorKycRecord | null> {
    try {
      const row = await prisma.vendorKyc.findUnique({ where: { vendorId } });
      if (row) return this.mapRow(row);
    } catch {
      // Fallback
    }

    const store = VendorDiskStore.loadRecord<VendorKycRecord>(KYC_FILE);
    return store[vendorId] || null;
  }

  async saveKyc(vendorId: string, input: SubmitVendorKycInput): Promise<VendorKycRecord> {
    let record: VendorKycRecord;

    try {
      const existing = await prisma.vendorKyc.findUnique({ where: { vendorId } });
      const data = {
        storeId: input.storeId || existing?.storeId || null,
        aadhaarNumber: input.aadhaarNumber,
        aadhaarFrontUrl: input.aadhaarFrontUrl,
        aadhaarBackUrl: input.aadhaarBackUrl,
        panNumber: input.panNumber,
        panDocumentUrl: input.panDocumentUrl,
        gstinNumber: input.gstinNumber || null,
        gstCertificateUrl: input.gstCertificateUrl || null,
        tradeLicenseUrl: input.tradeLicenseUrl || null,
        cancelledChequeUrl: input.cancelledChequeUrl || null,
        storeFrontPhotoUrl: input.storeFrontPhotoUrl || null,
        storeInsidePhotoUrl: input.storeInsidePhotoUrl || null,
        brandAuthorizationUrl: input.brandAuthorizationUrl || null,
        signatureUrl: input.signatureUrl || null,
        status: 'PENDING' as VendorKycStatus,
        rejectionReason: null,
      };

      const row = existing
        ? await prisma.vendorKyc.update({ where: { vendorId }, data })
        : await prisma.vendorKyc.create({ data: { vendorId, ...data } });

      record = this.mapRow(row);
    } catch {
      const store = VendorDiskStore.loadRecord<VendorKycRecord>(KYC_FILE);
      const existing = store[vendorId];
      const now = new Date().toISOString();
      record = {
        id: existing ? existing.id : `kyc_${Date.now()}`,
        vendorId,
        ...input,
        status: 'PENDING',
        rejectionReason: null,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
      };
    }

    const store = VendorDiskStore.loadRecord<VendorKycRecord>(KYC_FILE);
    store[vendorId] = record;
    VendorDiskStore.saveRecord(KYC_FILE, store);
    return record;
  }

  async updateStatus(storeOrVendorId: string, input: UpdateKycStatusInput): Promise<VendorKycRecord | null> {
    let updated: VendorKycRecord | null = null;

    try {
      const target = await prisma.vendorKyc.findFirst({
        where: {
          OR: [{ storeId: storeOrVendorId }, { vendorId: storeOrVendorId }],
        },
      });
      if (target) {
        const row = await prisma.vendorKyc.update({
          where: { id: target.id },
          data: {
            status: input.status as VendorKycStatus,
            rejectionReason: input.rejectionReason || null,
          },
        });
        updated = this.mapRow(row);
      }
    } catch {
      const store = VendorDiskStore.loadRecord<VendorKycRecord>(KYC_FILE);
      const existing =
        store[storeOrVendorId] ||
        Object.values(store).find((r) => r.storeId === storeOrVendorId);
      if (existing) {
        updated = {
          ...existing,
          status: input.status,
          rejectionReason: input.rejectionReason || null,
          updatedAt: new Date().toISOString(),
        };
      }
    }

    if (updated) {
      const store = VendorDiskStore.loadRecord<VendorKycRecord>(KYC_FILE);
      store[updated.vendorId] = updated;
      VendorDiskStore.saveRecord(KYC_FILE, store);
    }

    return updated;
  }
}
