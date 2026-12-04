import { VendorKycStatus, VendorOnboardingStep } from '@prisma/client';
import { prisma } from '../../config/database';
import { VendorDiskStore } from './utils/vendor-disk-store';
import { UpdateVendorProfileInput } from './vendor.validator';

export type OnboardingStepType =
  | 'OTP_VERIFIED'
  | 'REGISTERED'
  | 'BANK_ADDED'
  | 'STORE_ADDED'
  | 'KYC_SUBMITTED'
  | 'COMPLETED';

export type ApprovalStatusType = 'PENDING_SUBMISSION' | 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface VendorAccount {
  id: string;
  fullName?: string | null;
  phone: string;
  email?: string | null;
  alternatePhone?: string | null;
  businessName?: string | null;
  businessType: string;
  logoUrl?: string | null;
  shopPhotoUrls: string[];
  onboardingStep: OnboardingStepType;
  approvalStatus: ApprovalStatusType;
  isActive: boolean;
  isAudioOrderAlerts: boolean;
  isAutoAcceptOrders: boolean;
  isNotificationsEnabled: boolean;
  storeId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VendorOtpSession {
  phone: string;
  otpHash: string;
  expiresAt: string;
  attempts: number;
}

const VENDORS_FILE = 'vendor_profiles.json';
const OTP_FILE = 'vendor_otp_sessions.json';

const STEP_RANK: Record<OnboardingStepType, number> = {
  OTP_VERIFIED: 1,
  REGISTERED: 2,
  BANK_ADDED: 3,
  STORE_ADDED: 4,
  KYC_SUBMITTED: 5,
  COMPLETED: 6,
};

export class VendorRepository {
  private mapRow(raw: Record<string, unknown>): VendorAccount {
    return {
      id: String(raw.id),
      fullName: (raw.fullName as string | null) ?? null,
      phone: String(raw.phone),
      email: (raw.email as string | null) ?? null,
      alternatePhone: (raw.alternatePhone as string | null) ?? null,
      businessName: (raw.businessName as string | null) ?? null,
      businessType: String(raw.businessType || 'PROPRIETORSHIP'),
      logoUrl: (raw.logoUrl as string | null) ?? null,
      shopPhotoUrls: Array.isArray(raw.shopPhotoUrls) ? (raw.shopPhotoUrls as string[]) : [],
      onboardingStep: (raw.onboardingStep || 'OTP_VERIFIED') as OnboardingStepType,
      approvalStatus: (raw.approvalStatus || 'PENDING_SUBMISSION') as ApprovalStatusType,
      isActive: (raw.isActive as boolean | undefined) ?? true,
      isAudioOrderAlerts: (raw.isAudioOrderAlerts as boolean | undefined) ?? true,
      isAutoAcceptOrders: (raw.isAutoAcceptOrders as boolean | undefined) ?? false,
      isNotificationsEnabled: (raw.isNotificationsEnabled as boolean | undefined) ?? true,
      storeId: (raw.storeId as string | null) ?? null,
      createdAt: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      updatedAt: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : String(raw.updatedAt || raw.createdAt),
    };
  }

  private saveToDisk(vendor: VendorAccount): void {
    const store = VendorDiskStore.loadRecord<VendorAccount>(VENDORS_FILE);
    store[vendor.id] = vendor;
    VendorDiskStore.saveRecord(VENDORS_FILE, store);
  }

  async findByPhoneOrEmail(identifier: string): Promise<VendorAccount | null> {
    const clean = identifier.trim();
    const idLower = clean.toLowerCase();

    try {
      const row = await prisma.vendor.findFirst({
        where: {
          OR: [
            { phone: clean },
            { email: { equals: clean, mode: 'insensitive' } },
          ],
        },
      });
      if (row) return this.mapRow(row);
    } catch {
      // Fallback to disk cache
    }

    const store = VendorDiskStore.loadRecord<VendorAccount>(VENDORS_FILE);
    for (const v of Object.values(store)) {
      if (v.phone === clean || (v.email && v.email.toLowerCase() === idLower)) {
        return v;
      }
    }
    return null;
  }

  async findById(vendorId: string): Promise<VendorAccount | null> {
    try {
      const row = await prisma.vendor.findUnique({ where: { id: vendorId } });
      if (row) return this.mapRow(row);
    } catch {
      // Fallback to disk cache
    }

    const store = VendorDiskStore.loadRecord<VendorAccount>(VENDORS_FILE);
    return store[vendorId] || null;
  }

  async create(data: {
    id?: string;
    phone: string;
    fullName?: string | null;
    email?: string | null;
    alternatePhone?: string | null;
    businessName?: string | null;
    businessType?: string;
    logoUrl?: string | null;
    shopPhotoUrls?: string[];
    onboardingStep?: OnboardingStepType;
    approvalStatus?: ApprovalStatusType;
  }): Promise<VendorAccount> {
    const now = new Date().toISOString();
    let created: VendorAccount;

    try {
      const row = await prisma.vendor.create({
        data: {
          ...(data.id ? { id: data.id } : {}),
          phone: data.phone,
          fullName: data.fullName || null,
          email: data.email || null,
          alternatePhone: data.alternatePhone || null,
          businessName: data.businessName || null,
          businessType: data.businessType || 'PROPRIETORSHIP',
          logoUrl: data.logoUrl || null,
          shopPhotoUrls: data.shopPhotoUrls || [],
          onboardingStep: (data.onboardingStep || 'OTP_VERIFIED') as VendorOnboardingStep,
          approvalStatus: (data.approvalStatus || 'PENDING_SUBMISSION') as VendorKycStatus,
        },
      });
      created = this.mapRow(row);
    } catch {
      created = {
        id: data.id || `vnd_${Date.now()}`,
        phone: data.phone,
        fullName: data.fullName || null,
        email: data.email || null,
        alternatePhone: data.alternatePhone || null,
        businessName: data.businessName || null,
        businessType: data.businessType || 'PROPRIETORSHIP',
        logoUrl: data.logoUrl || null,
        shopPhotoUrls: data.shopPhotoUrls || [],
        onboardingStep: data.onboardingStep || 'OTP_VERIFIED',
        approvalStatus: data.approvalStatus || 'PENDING_SUBMISSION',
        isActive: true,
        isAudioOrderAlerts: true,
        isAutoAcceptOrders: false,
        isNotificationsEnabled: true,
        storeId: null,
        createdAt: now,
        updatedAt: now,
      };
    }

    this.saveToDisk(created);
    return created;
  }

  async updateVendor(
    vendorId: string,
    updates: UpdateVendorProfileInput & {
      onboardingStep?: OnboardingStepType;
      approvalStatus?: ApprovalStatusType;
      storeId?: string;
    }
  ): Promise<VendorAccount | null> {
    let updated: VendorAccount | null = null;

    try {
      const row = await prisma.vendor.update({
        where: { id: vendorId },
        data: {
          ...(updates.fullName !== undefined ? { fullName: updates.fullName } : {}),
          ...(updates.email !== undefined ? { email: updates.email } : {}),
          ...(updates.alternatePhone !== undefined ? { alternatePhone: updates.alternatePhone } : {}),
          ...(updates.businessName !== undefined ? { businessName: updates.businessName } : {}),
          ...(updates.businessType !== undefined ? { businessType: updates.businessType } : {}),
          ...(updates.logoUrl !== undefined ? { logoUrl: updates.logoUrl } : {}),
          ...(updates.shopPhotoUrls !== undefined ? { shopPhotoUrls: updates.shopPhotoUrls } : {}),
          ...(updates.isAudioOrderAlerts !== undefined
            ? { isAudioOrderAlerts: updates.isAudioOrderAlerts }
            : {}),
          ...(updates.isAutoAcceptOrders !== undefined
            ? { isAutoAcceptOrders: updates.isAutoAcceptOrders }
            : {}),
          ...(updates.isNotificationsEnabled !== undefined
            ? { isNotificationsEnabled: updates.isNotificationsEnabled }
            : {}),
          ...(updates.onboardingStep
            ? { onboardingStep: updates.onboardingStep as VendorOnboardingStep }
            : {}),
          ...(updates.approvalStatus
            ? { approvalStatus: updates.approvalStatus as VendorKycStatus }
            : {}),
          ...(updates.storeId !== undefined ? { storeId: updates.storeId } : {}),
        },
      });
      updated = this.mapRow(row);
    } catch {
      const existing = await this.findById(vendorId);
      if (!existing) return null;
      updated = {
        ...existing,
        ...updates,
        updatedAt: new Date().toISOString(),
      };
    }

    if (updated) this.saveToDisk(updated);
    return updated;
  }

  async advanceOnboardingStep(vendorId: string, targetStep: OnboardingStepType): Promise<VendorAccount | null> {
    const existing = await this.findById(vendorId);
    if (!existing) return null;

    if (STEP_RANK[existing.onboardingStep] >= STEP_RANK[targetStep]) {
      return existing;
    }
    return this.updateVendor(vendorId, { onboardingStep: targetStep });
  }

  async attachStoreId(vendorId: string, storeId: string): Promise<VendorAccount | null> {
    const existing = await this.findById(vendorId);
    const nextStep: OnboardingStepType =
      existing && STEP_RANK[existing.onboardingStep] >= STEP_RANK.STORE_ADDED
        ? existing.onboardingStep
        : 'STORE_ADDED';
    return this.updateVendor(vendorId, { storeId, onboardingStep: nextStep });
  }

  async setApprovalStatus(
    vendorId: string,
    approvalStatus: ApprovalStatusType,
    onboardingStep?: OnboardingStepType
  ): Promise<VendorAccount | null> {
    return this.updateVendor(vendorId, {
      approvalStatus,
      ...(onboardingStep ? { onboardingStep } : {}),
    });
  }

  async createOtpSession(phone: string, otpHash: string, expiresAt: Date): Promise<void> {
    try {
      await prisma.vendorOtpSession.create({
        data: { phone, otpHash, expiresAt, attempts: 0 },
      });
    } catch {
      // Fallback to disk store
    }

    const sessions = VendorDiskStore.loadRecord<VendorOtpSession>(OTP_FILE);
    sessions[phone] = {
      phone,
      otpHash,
      expiresAt: expiresAt.toISOString(),
      attempts: 0,
    };
    VendorDiskStore.saveRecord(OTP_FILE, sessions);
  }

  async getOtpSession(phone: string): Promise<VendorOtpSession | null> {
    try {
      const row = await prisma.vendorOtpSession.findFirst({
        where: { phone, isVerified: false },
        orderBy: { createdAt: 'desc' },
      });
      if (row) {
        if (new Date() > row.expiresAt) return null;
        return {
          phone: row.phone,
          otpHash: row.otpHash,
          expiresAt: row.expiresAt.toISOString(),
          attempts: row.attempts,
        };
      }
    } catch {
      // Fallback to disk store
    }

    const sessions = VendorDiskStore.loadRecord<VendorOtpSession>(OTP_FILE);
    const session = sessions[phone];
    if (!session) return null;
    if (new Date() > new Date(session.expiresAt)) {
      delete sessions[phone];
      VendorDiskStore.saveRecord(OTP_FILE, sessions);
      return null;
    }
    return session;
  }

  async incrementOtpAttempts(phone: string): Promise<void> {
    try {
      const row = await prisma.vendorOtpSession.findFirst({
        where: { phone, isVerified: false },
        orderBy: { createdAt: 'desc' },
      });
      if (row) {
        await prisma.vendorOtpSession.update({
          where: { id: row.id },
          data: { attempts: { increment: 1 } },
        });
      }
    } catch {
      // Fallback
    }

    const sessions = VendorDiskStore.loadRecord<VendorOtpSession>(OTP_FILE);
    if (sessions[phone]) {
      sessions[phone].attempts += 1;
      VendorDiskStore.saveRecord(OTP_FILE, sessions);
    }
  }

  async clearOtpSession(phone: string): Promise<void> {
    try {
      await prisma.vendorOtpSession.updateMany({
        where: { phone, isVerified: false },
        data: { isVerified: true },
      });
    } catch {
      // Fallback
    }

    const sessions = VendorDiskStore.loadRecord<VendorOtpSession>(OTP_FILE);
    delete sessions[phone];
    VendorDiskStore.saveRecord(OTP_FILE, sessions);
  }
}
