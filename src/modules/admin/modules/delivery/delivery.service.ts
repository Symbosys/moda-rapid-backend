import { prisma } from '../../../../config/database';
import { NotFoundError } from '../../../../common/errors/app-error';

export class AdminDeliveryService {
  private mapKycStatus(status: string): 'APPROVED' | 'NEW' | 'REJECTED' | 'BLOCKED' {
    if (status === 'VERIFIED') return 'APPROVED';
    if (status === 'REJECTED') return 'REJECTED';
    return 'NEW';
  }

  async listPartners(search?: string) {
    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { phone: { contains: search, mode: 'insensitive' as const } },
            { cityZone: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const partners = await prisma.deliveryPartner.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        kyc: true,
        bankAccounts: true,
        wallet: true,
        _count: { select: { assignments: true } },
      },
    });

    return partners.map((p) => ({
      id: p.id,
      name: p.name || 'Rider',
      mobile: p.phone,
      email: p.email || '—',
      city: p.cityZone,
      vehicleType: p.vehicleType,
      vehicleNumber: p.vehicleNumber || '—',
      status: this.mapKycStatus(p.kycStatus),
      isOnline: p.isOnline,
      isAvailable: p.isAvailable,
      rating: p.rating,
      completedDeliveries: p._count.assignments,
      walletBalance: Number(p.wallet?.availableBalance || 0),
    }));
  }

  async getPartnerById(id: string) {
    const p = await prisma.deliveryPartner.findUnique({
      where: { id },
      include: {
        kyc: true,
        bankAccounts: true,
        wallet: {
          include: {
            transactions: { take: 20, orderBy: { createdAt: 'desc' } },
          },
        },
        assignments: {
          take: 20,
          orderBy: { assignedAt: 'desc' },
          include: {
            order: {
              include: {
                store: { select: { name: true } },
                user: { select: { fullName: true, phoneNumber: true } },
              },
            },
          },
        },
      },
    });

    if (!p) {
      throw new NotFoundError('Delivery partner not found');
    }

    const bank = p.bankAccounts[0];

    return {
      id: p.id,
      name: p.name || 'Rider',
      mobile: p.phone,
      email: p.email || '—',
      city: p.cityZone,
      vehicleType: p.vehicleType,
      vehicleNumber: p.vehicleNumber || '—',
      status: this.mapKycStatus(p.kycStatus),
      isOnline: p.isOnline,
      isAvailable: p.isAvailable,
      rating: p.rating,
      completedDeliveries: p.assignments.length,
      walletBalance: Number(p.wallet?.availableBalance || 0),
      documents: {
        drivingLicense: p.kyc?.drivingLicenseNumber || 'Not Submitted',
        aadhaar: p.kyc?.idProofNumber || 'Not Submitted',
        rcNumber: p.kyc?.rcNumber || 'Not Submitted',
        verified: p.kycStatus === 'VERIFIED',
      },
      bankAccount: {
        bankName: bank?.bankName || 'Not Added',
        accountNumber: bank?.accountNumber || '—',
        ifsc: bank?.ifscCode || '—',
      },
      payouts: (p.wallet?.transactions || []).map((tx) => ({
        id: tx.id,
        amount: Number(tx.amount),
        status: tx.status === 'SETTLED' || tx.status === 'COMPLETED' ? 'PAID' : 'PENDING',
        date: tx.createdAt.toISOString().slice(0, 10),
      })),
      orders: p.assignments.map((a) => ({
        id: a.order.id,
        orderNumber: a.order.id,
        storeName: a.order.store.name,
        customerName: a.order.user.fullName || a.order.user.phoneNumber,
        status: a.order.orderStatus,
      })),
    };
  }

  async updatePartnerStatus(
    id: string,
    status: 'APPROVED' | 'REJECTED' | 'BLOCKED',
    reason?: string
  ) {
    const existing = await prisma.deliveryPartner.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Delivery partner not found');
    }

    const nextKyc =
      status === 'APPROVED'
        ? 'VERIFIED'
        : status === 'REJECTED'
        ? 'REJECTED'
        : existing.kycStatus;

    await prisma.$transaction(async (tx) => {
      await tx.deliveryPartner.update({
        where: { id },
        data: {
          kycStatus: nextKyc,
          ...(status === 'BLOCKED' ? { isOnline: false, isAvailable: false } : {}),
        },
      });
      if (reason && status !== 'APPROVED') {
        await tx.deliveryKyc.updateMany({
          where: { partnerId: id },
          data: {
            status: status === 'REJECTED' ? 'REJECTED' : undefined,
            rejectionReason: reason,
          },
        });
      }
    });

    return { id, status };
  }

  // Delivery Gigs & Slots
  async listGigs() {
    const gigs = await prisma.deliveryGig.findMany({
      orderBy: { date: 'desc' },
      include: { slots: { orderBy: { startTime: 'asc' } } },
    });

    return gigs.map((g) => ({
      id: g.id,
      date: g.date,
      slots: g.slots.map((s) => ({
        id: s.id,
        startTime: s.startTime,
        endTime: s.endTime,
        hourlyRate: Number(s.hourlyRate),
        totalCapacity: s.totalCapacity,
        bookedCount: s.bookedCount,
      })),
    }));
  }

  async createGig(input: {
    date: string;
    slots: { startTime: string; endTime: string; hourlyRate: number; totalCapacity: number }[];
  }) {
    const existing = await prisma.deliveryGig.findUnique({
      where: { date: input.date },
    });

    const gig = existing
      ? await prisma.deliveryGig.update({
          where: { id: existing.id },
          data: {
            slots: {
              create: input.slots.map((s) => ({
                startTime: s.startTime,
                endTime: s.endTime,
                hourlyRate: s.hourlyRate,
                totalCapacity: s.totalCapacity,
              })),
            },
          },
          include: { slots: true },
        })
      : await prisma.deliveryGig.create({
          data: {
            date: input.date,
            slots: {
              create: input.slots.map((s) => ({
                startTime: s.startTime,
                endTime: s.endTime,
                hourlyRate: s.hourlyRate,
                totalCapacity: s.totalCapacity,
              })),
            },
          },
          include: { slots: true },
        });

    return {
      id: gig.id,
      date: gig.date,
      slots: gig.slots.map((s) => ({
        id: s.id,
        startTime: s.startTime,
        endTime: s.endTime,
        hourlyRate: Number(s.hourlyRate),
        totalCapacity: s.totalCapacity,
        bookedCount: s.bookedCount,
      })),
    };
  }

  async updateGigSlot(
    slotId: string,
    input: { startTime?: string; endTime?: string; hourlyRate?: number; totalCapacity?: number }
  ) {
    const existing = await prisma.deliveryGigSlot.findUnique({ where: { id: slotId } });
    if (!existing) {
      throw new NotFoundError('Gig slot not found');
    }

    const updated = await prisma.deliveryGigSlot.update({
      where: { id: slotId },
      data: input,
    });

    return {
      id: updated.id,
      startTime: updated.startTime,
      endTime: updated.endTime,
      hourlyRate: Number(updated.hourlyRate),
      totalCapacity: updated.totalCapacity,
      bookedCount: updated.bookedCount,
    };
  }

  async deleteGigSlot(slotId: string) {
    const existing = await prisma.deliveryGigSlot.findUnique({ where: { id: slotId } });
    if (!existing) {
      throw new NotFoundError('Gig slot not found');
    }
    await prisma.deliveryGigSlot.delete({ where: { id: slotId } });
    return { deletedSlotId: slotId };
  }
}
