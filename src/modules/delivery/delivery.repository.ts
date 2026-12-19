import {
  DeliveryBankAccount,
  DeliveryKyc,
  DeliveryKycStatus,
  DeliveryOtpSession,
  DeliveryPartner,
  DeliveryVehicleType,
  OrderStatusEnum,
} from '@prisma/client';
import { prisma } from '../../config/database';
import { calculateDistanceKm, OrderWithDeliveryDetails } from './delivery.utils';

export type DeliveryPartnerWithDetails = DeliveryPartner & {
  kyc: DeliveryKyc | null;
  bankAccounts: DeliveryBankAccount[];
};

export interface DeliveryOnboardingPersistenceInput {
  name?: string;
  email?: string | null;
  cityZone?: string;
  avatar?: string;
  vehicleType?: DeliveryVehicleType;
  vehicleNumber?: string;
  drivingLicenseNumber?: string;
  rcNumber?: string;
  idProofNumber?: string;
  dlFrontUrl?: string;
  dlBackUrl?: string;
  rcImageUrl?: string;
  idImageUrl?: string;
  accountHolderName?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  upiId?: string;
}

const PARTNER_INCLUDE = {
  kyc: true,
  bankAccounts: {
    orderBy: [{ isPrimary: 'desc' as const }, { updatedAt: 'desc' as const }],
    take: 1,
  },
};

export class DeliveryRepository {
  async pingDatabase(): Promise<boolean> {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async findById(partnerId: string): Promise<DeliveryPartnerWithDetails | null> {
    return prisma.deliveryPartner.findUnique({
      where: { id: partnerId },
      include: PARTNER_INCLUDE,
    });
  }

  async findByPhone(phone: string): Promise<DeliveryPartnerWithDetails | null> {
    return prisma.deliveryPartner.findUnique({
      where: { phone },
      include: PARTNER_INCLUDE,
    });
  }

  async createOtpSession(
    phone: string,
    otpHash: string,
    expiresAt: Date,
    partnerId?: string
  ): Promise<DeliveryOtpSession> {
    await prisma.deliveryOtpSession.deleteMany({
      where: { phone, isVerified: false },
    });
    return prisma.deliveryOtpSession.create({
      data: {
        phone,
        otpHash,
        expiresAt,
        ...(partnerId ? { partnerId } : {}),
      },
    });
  }

  async getActiveOtpSession(phone: string): Promise<DeliveryOtpSession | null> {
    return prisma.deliveryOtpSession.findFirst({
      where: {
        phone,
        isVerified: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async incrementOtpAttempts(sessionId: string): Promise<void> {
    await prisma.deliveryOtpSession.update({
      where: { id: sessionId },
      data: { attempts: { increment: 1 } },
    });
  }

  async markOtpVerified(sessionId: string, partnerId: string): Promise<void> {
    await prisma.deliveryOtpSession.update({
      where: { id: sessionId },
      data: { isVerified: true, partnerId },
    });
  }

  async createPartnerWithWallet(phone: string): Promise<DeliveryPartnerWithDetails> {
    return prisma.$transaction(async (tx) => {
      const partner = await tx.deliveryPartner.create({
        data: {
          phone,
          name: '',
          isOnline: false,
          isAvailable: true,
          kycStatus: DeliveryKycStatus.NOT_SUBMITTED,
        },
      });

      await tx.deliveryWallet.create({
        data: { partnerId: partner.id },
      });

      return tx.deliveryPartner.findUniqueOrThrow({
        where: { id: partner.id },
        include: PARTNER_INCLUDE,
      });
    });
  }

  async upsertPartnerOnboardingAndDetails(
    partnerId: string,
    data: DeliveryOnboardingPersistenceInput,
    options?: { submitKyc?: boolean }
  ): Promise<DeliveryPartnerWithDetails> {
    const submitKyc = options?.submitKyc === true;

    return prisma.$transaction(async (tx) => {
      const hasKycFields =
        submitKyc ||
        Boolean(
          data.drivingLicenseNumber ||
            data.rcNumber ||
            data.idProofNumber ||
            data.dlFrontUrl ||
            data.dlBackUrl ||
            data.rcImageUrl ||
            data.idImageUrl
        );

      const hasBankFields = Boolean(
        data.accountHolderName ||
          data.bankName ||
          data.accountNumber ||
          data.ifscCode ||
          data.upiId
      );

      await tx.deliveryPartner.update({
        where: { id: partnerId },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.email !== undefined ? { email: data.email } : {}),
          ...(data.cityZone !== undefined && data.cityZone.length > 0
            ? { cityZone: data.cityZone }
            : {}),
          ...(data.avatar !== undefined ? { avatar: data.avatar } : {}),
          ...(data.vehicleType !== undefined ? { vehicleType: data.vehicleType } : {}),
          ...(data.vehicleNumber !== undefined
            ? { vehicleNumber: data.vehicleNumber }
            : {}),
          ...(submitKyc ? { kycStatus: DeliveryKycStatus.PENDING } : {}),
        },
      });

      if (hasKycFields) {
        await tx.deliveryKyc.upsert({
          where: { partnerId },
          create: {
            partnerId,
            drivingLicenseNumber: data.drivingLicenseNumber ?? '',
            rcNumber: data.rcNumber ?? '',
            idProofNumber: data.idProofNumber ?? '',
            dlFrontUrl: data.dlFrontUrl ?? '',
            dlBackUrl: data.dlBackUrl ?? '',
            rcImageUrl: data.rcImageUrl ?? '',
            idImageUrl: data.idImageUrl ?? '',
            status: submitKyc
              ? DeliveryKycStatus.PENDING
              : DeliveryKycStatus.NOT_SUBMITTED,
          },
          update: {
            ...(data.drivingLicenseNumber !== undefined
              ? { drivingLicenseNumber: data.drivingLicenseNumber }
              : {}),
            ...(data.rcNumber !== undefined ? { rcNumber: data.rcNumber } : {}),
            ...(data.idProofNumber !== undefined
              ? { idProofNumber: data.idProofNumber }
              : {}),
            ...(data.dlFrontUrl !== undefined ? { dlFrontUrl: data.dlFrontUrl } : {}),
            ...(data.dlBackUrl !== undefined ? { dlBackUrl: data.dlBackUrl } : {}),
            ...(data.rcImageUrl !== undefined ? { rcImageUrl: data.rcImageUrl } : {}),
            ...(data.idImageUrl !== undefined ? { idImageUrl: data.idImageUrl } : {}),
            ...(submitKyc
              ? {
                  status: DeliveryKycStatus.PENDING,
                  submittedAt: new Date(),
                  rejectionReason: null,
                }
              : {}),
          },
        });
      }

      if (hasBankFields) {
        const existingBank = await tx.deliveryBankAccount.findFirst({
          where: { partnerId, isPrimary: true },
        });
        if (existingBank) {
          await tx.deliveryBankAccount.update({
            where: { id: existingBank.id },
            data: {
              ...(data.accountHolderName !== undefined
                ? { accountHolderName: data.accountHolderName }
                : {}),
              ...(data.bankName !== undefined ? { bankName: data.bankName } : {}),
              ...(data.accountNumber !== undefined
                ? { accountNumber: data.accountNumber }
                : {}),
              ...(data.ifscCode !== undefined ? { ifscCode: data.ifscCode } : {}),
              ...(data.upiId !== undefined ? { upiId: data.upiId } : {}),
            },
          });
        } else {
          await tx.deliveryBankAccount.create({
            data: {
              partnerId,
              accountHolderName: data.accountHolderName ?? '',
              bankName: data.bankName ?? '',
              accountNumber: data.accountNumber ?? '',
              ifscCode: data.ifscCode ?? '',
              upiId: data.upiId ?? null,
              isPrimary: true,
            },
          });
        }
      }

      if (submitKyc) {
        await tx.deliveryNotification.create({
          data: {
            partnerId,
            title: 'Verification Documents Submitted',
            message:
              'Your onboarding and KYC documents are under review and will be verified shortly.',
            category: 'system',
          },
        });
      }

      return tx.deliveryPartner.findUniqueOrThrow({
        where: { id: partnerId },
        include: PARTNER_INCLUDE,
      });
    });
  }

  async updateKycStatus(
    partnerId: string,
    status: DeliveryKycStatus
  ): Promise<DeliveryPartnerWithDetails> {
    return prisma.$transaction(async (tx) => {
      await tx.deliveryPartner.update({
        where: { id: partnerId },
        data: { kycStatus: status },
      });

      await tx.deliveryKyc.upsert({
        where: { partnerId },
        create: {
          partnerId,
          status,
          verifiedAt: status === DeliveryKycStatus.VERIFIED ? new Date() : null,
        },
        update: {
          status,
          verifiedAt: status === DeliveryKycStatus.VERIFIED ? new Date() : null,
        },
      });

      if (status === DeliveryKycStatus.VERIFIED) {
        await tx.deliveryNotification.create({
          data: {
            partnerId,
            title: 'KYC Documents Verified',
            message:
              'Your account is approved! You can now go Online and accept 30-min orders.',
            category: 'system',
          },
        });
      }

      return tx.deliveryPartner.findUniqueOrThrow({
        where: { id: partnerId },
        include: PARTNER_INCLUDE,
      });
    });
  }

  async updateDutyStatus(
    partnerId: string,
    isOnline: boolean,
    isAvailable: boolean
  ): Promise<DeliveryPartnerWithDetails> {
    return prisma.deliveryPartner.update({
      where: { id: partnerId },
      data: { isOnline, isAvailable },
      include: PARTNER_INCLUDE,
    });
  }

  async updatePartnerLocation(
    partnerId: string,
    latitude: number,
    longitude: number
  ): Promise<DeliveryPartner> {
    return prisma.deliveryPartner.update({
      where: { id: partnerId },
      data: { latitude, longitude },
    });
  }

  async findActiveAssignmentOrder(
    partnerId: string
  ): Promise<OrderWithDeliveryDetails | null> {
    return prisma.order.findFirst({
      where: {
        orderStatus: {
          in: [
            OrderStatusEnum.PARTNER_ASSIGNED,
            OrderStatusEnum.PICKED_UP,
            OrderStatusEnum.OUT_FOR_DELIVERY,
          ],
        },
        assignment: {
          deliveryPartnerId: partnerId,
        },
      },
      include: {
        store: true,
        deliveryAddress: true,
        items: true,
        user: { select: { id: true, fullName: true, phoneNumber: true } },
        assignment: { include: { partner: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findAvailableOrdersForPartner(
    partnerId: string,
    limit = 15,
    partnerLat?: number | null,
    partnerLng?: number | null,
    cityZone?: string | null
  ): Promise<OrderWithDeliveryDetails[]> {
    const fetchLimit = Math.max(limit * 2, 30);
    const orders = await prisma.order.findMany({
      where: {
        orderStatus: {
          in: [
            OrderStatusEnum.ORDER_ACCEPTED,
            OrderStatusEnum.PREPARING_ORDER,
            OrderStatusEnum.READY_FOR_PICKUP,
          ],
        },
        assignment: { is: null },
        rejections: {
          none: { partnerId },
        },
      },
      include: {
        store: true,
        deliveryAddress: true,
        items: true,
        user: { select: { id: true, fullName: true, phoneNumber: true } },
        assignment: { include: { partner: true } },
      },
      orderBy: { placedAt: 'asc' },
      take: fetchLimit,
    });

    const normalizedZone = (cityZone || '').trim().toLowerCase();
    const statusPriority: Partial<Record<OrderStatusEnum, number>> = {
      [OrderStatusEnum.READY_FOR_PICKUP]: 3,
      [OrderStatusEnum.PREPARING_ORDER]: 2,
      [OrderStatusEnum.ORDER_ACCEPTED]: 1,
    };

    const ranked = orders.map((order) => {
      const zoneMatch =
        normalizedZone.length > 0 &&
        (order.store.city || '').trim().toLowerCase() === normalizedZone
          ? 1
          : 0;
      const readiness = statusPriority[order.orderStatus] ?? 0;
      const distanceKm = calculateDistanceKm(
        partnerLat,
        partnerLng,
        order.store.latitude,
        order.store.longitude,
        99
      );
      return { order, zoneMatch, readiness, distanceKm };
    });

    ranked.sort((a, b) => {
      if (b.zoneMatch !== a.zoneMatch) return b.zoneMatch - a.zoneMatch;
      if (b.readiness !== a.readiness) return b.readiness - a.readiness;
      if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      return a.order.placedAt.getTime() - b.order.placedAt.getTime();
    });

    return ranked.slice(0, limit).map((r) => r.order);
  }

  async getDashboardKpis(partnerId: string): Promise<{
    todayEarnings: number;
    tripsCompleted: number;
  }> {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [todayCompletedAssignments, todayCreditAgg, wallet] = await Promise.all([
      prisma.orderAssignment.count({
        where: {
          deliveryPartnerId: partnerId,
          deliveredAt: { gte: startOfToday },
        },
      }),
      prisma.deliveryWalletTransaction.aggregate({
        where: {
          partnerId,
          isCredit: true,
          createdAt: { gte: startOfToday },
        },
        _sum: { amount: true },
      }),
      prisma.deliveryWallet.findUnique({
        where: { partnerId },
        select: { todayEarnings: true },
      }),
    ]);

    const txnSum = Number(todayCreditAgg._sum.amount ?? 0);
    const todayEarnings =
      txnSum > 0 ? txnSum : Number(wallet?.todayEarnings ?? 0);

    return {
      todayEarnings,
      tripsCompleted: todayCompletedAssignments,
    };
  }

  async persistUploadedAssetUrl(params: {
    partnerId: string;
    url: string;
    folder?: string;
    field?: string;
    orderId?: string;
  }): Promise<string | null> {
    const target = (params.field || params.folder || '').trim().toLowerCase();
    const url = params.url.trim();
    if (!url || !params.partnerId) return null;

    if (target === 'avatar' || target === 'profile') {
      await prisma.deliveryPartner.update({
        where: { id: params.partnerId },
        data: { avatar: url },
      });
      return 'avatar';
    }

    if (target === 'dl_front' || target === 'dlfront' || target === 'dlfronturl') {
      await prisma.deliveryKyc.upsert({
        where: { partnerId: params.partnerId },
        create: {
          partnerId: params.partnerId,
          dlFrontUrl: url,
          status: DeliveryKycStatus.NOT_SUBMITTED,
        },
        update: { dlFrontUrl: url },
      });
      return 'dlFrontUrl';
    }

    if (target === 'dl_back' || target === 'dlback' || target === 'dlbackurl') {
      await prisma.deliveryKyc.upsert({
        where: { partnerId: params.partnerId },
        create: {
          partnerId: params.partnerId,
          dlBackUrl: url,
          status: DeliveryKycStatus.NOT_SUBMITTED,
        },
        update: { dlBackUrl: url },
      });
      return 'dlBackUrl';
    }

    if (target === 'rc' || target === 'rc_image' || target === 'rcimageurl') {
      await prisma.deliveryKyc.upsert({
        where: { partnerId: params.partnerId },
        create: {
          partnerId: params.partnerId,
          rcImageUrl: url,
          status: DeliveryKycStatus.NOT_SUBMITTED,
        },
        update: { rcImageUrl: url },
      });
      return 'rcImageUrl';
    }

    if (
      target === 'id' ||
      target === 'id_image' ||
      target === 'idimageurl' ||
      target === 'aadhaar' ||
      target === 'pan'
    ) {
      await prisma.deliveryKyc.upsert({
        where: { partnerId: params.partnerId },
        create: {
          partnerId: params.partnerId,
          idImageUrl: url,
          status: DeliveryKycStatus.NOT_SUBMITTED,
        },
        update: { idImageUrl: url },
      });
      return 'idImageUrl';
    }

    if ((target === 'proof' || target === 'proofphotourl') && params.orderId?.trim()) {
      const updated = await prisma.orderAssignment.updateMany({
        where: {
          orderId: params.orderId.trim(),
          deliveryPartnerId: params.partnerId,
        },
        data: { proofPhotoUrl: url },
      });
      return updated.count > 0 ? 'proofPhotoUrl' : null;
    }

    return null;
  }
}
