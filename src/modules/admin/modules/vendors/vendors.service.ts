import { prisma } from '../../../../config/database';
import { ConflictError, NotFoundError } from '../../../../common/errors/app-error';
import { StoreService } from '../../../stores/store.service';

export class AdminVendorsService {
  private mapStoreStatus(
    isActive: boolean,
    approvalStatus?: string | null
  ): 'APPROVED' | 'NEW' | 'BLOCKED' | 'REJECTED' {
    if (!isActive) return 'BLOCKED';
    if (approvalStatus === 'VERIFIED') return 'APPROVED';
    if (approvalStatus === 'REJECTED') return 'REJECTED';
    return 'NEW';
  }

  async listVendors(params: { search?: string; page: number; limit: number }) {
    const skip = (params.page - 1) * params.limit;
    const where = params.search
      ? {
          OR: [
            { name: { contains: params.search, mode: 'insensitive' as const } },
            { city: { contains: params.search, mode: 'insensitive' as const } },
            { email: { contains: params.search, mode: 'insensitive' as const } },
            {
              owner: {
                fullName: { contains: params.search, mode: 'insensitive' as const },
              },
            },
          ],
        }
      : {};

    const [stores, totalVendors] = await Promise.all([
      prisma.store.findMany({
        where,
        skip,
        take: params.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          owner: {
            include: { wallet: true },
          },
          vendor: {
            include: { wallet: true },
          },
          _count: { select: { orders: true } },
        },
      }),
      prisma.store.count({ where }),
    ]);

    return {
      vendors: stores.map((s) => {
        const linkedVendor = s.vendor || s.owner;
        return {
          id: s.id,
          shopName: s.name,
          ownerName: linkedVendor?.fullName || linkedVendor?.businessName || 'Store Partner',
          mobile: s.phone,
          email: s.email || linkedVendor?.email || '—',
          city: s.city,
          address: s.addressText,
          storeType: s.isBrandStore ? ('Brand Store' as const) : ('Boutique' as const),
          rating: s.rating,
          totalOrders: s._count.orders,
          walletBalance: Number(linkedVendor?.wallet?.availableBalance || 0),
          status: this.mapStoreStatus(s.isActive, linkedVendor?.approvalStatus),
          isActive: s.isActive,
          isAutoAcceptOrders: linkedVendor?.isAutoAcceptOrders ?? false,
        };
      }),
      totalVendors,
      page: params.page,
      totalPages: Math.max(1, Math.ceil(totalVendors / params.limit)),
    };
  }

  async getVendorById(storeId: string) {
    const store = await prisma.store.findUnique({
      where: { id: storeId },
      include: {
        owner: {
          include: { kyc: true, bankAccounts: true, wallet: { include: { transactions: { take: 20, orderBy: { createdAt: 'desc' } } } } },
        },
        vendor: {
          include: { kyc: true, bankAccounts: true, wallet: { include: { transactions: { take: 20, orderBy: { createdAt: 'desc' } } } } },
        },
        products: {
          take: 50,
          include: {
            category: { select: { name: true } },
            variants: { select: { stockQuantity: true } },
          },
        },
        orders: {
          take: 20,
          orderBy: { placedAt: 'desc' },
          include: { user: { select: { fullName: true, phoneNumber: true } } },
        },
      },
    });

    if (!store) {
      throw new NotFoundError('Vendor store not found');
    }

    const linkedVendor = store.vendor || store.owner;
    const bank = linkedVendor?.bankAccounts?.[0];
    const categories = Array.from(
      new Set(store.products.map((p) => p.category?.name).filter(Boolean) as string[])
    );

    return {
      id: store.id,
      shopName: store.name,
      ownerName: linkedVendor?.fullName || linkedVendor?.businessName || 'Store Partner',
      mobile: store.phone,
      email: store.email || linkedVendor?.email || '—',
      city: store.city,
      address: store.addressText,
      storeType: store.isBrandStore ? ('Brand Store' as const) : ('Boutique' as const),
      rating: store.rating,
      totalOrders: store.orders.length,
      walletBalance: Number(linkedVendor?.wallet?.availableBalance || 0),
      status: this.mapStoreStatus(store.isActive, linkedVendor?.approvalStatus),
      isActive: store.isActive,
      isAutoAcceptOrders: linkedVendor?.isAutoAcceptOrders ?? false,
      gstNumber: linkedVendor?.kyc?.gstinNumber || 'Not Submitted',
      panNumber: linkedVendor?.kyc?.panNumber || 'Not Submitted',
      bankAccount: {
        bankName: bank?.bankName || 'Not Added',
        accountNumber: bank?.accountNumber || '—',
        ifsc: bank?.ifscCode || '—',
        holderName: bank?.accountHolderName || '—',
      },
      categories,
      products: store.products.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category?.name || 'Apparel',
        price: Number(p.sellingPrice),
        stock: p.variants.reduce((sum, v) => sum + v.stockQuantity, 0),
        isAvailable: p.isActive,
      })),
      orders: store.orders.map((o) => ({
        id: o.id,
        orderNumber: o.id,
        customerName: o.user.fullName || o.user.phoneNumber,
        subtotal: Number(o.totalAmount),
        orderStatus: o.orderStatus,
      })),
      payouts: (linkedVendor?.wallet?.transactions || []).map((tx) => ({
        id: tx.id,
        amount: Number(tx.amount),
        status: tx.status === 'SETTLED' || tx.status === 'COMPLETED' ? 'PAID' : 'PENDING',
        date: tx.createdAt.toISOString().slice(0, 10),
      })),
    };
  }

  async updateVendorStatus(
    storeId: string,
    status: 'APPROVED' | 'REJECTED' | 'BLOCKED',
    reason?: string
  ) {
    const store = await prisma.store.findUnique({
      where: { id: storeId },
      include: { vendor: true, owner: true },
    });
    if (!store) {
      throw new NotFoundError('Vendor store not found');
    }

    const vendorId = store.vendor?.id || store.vendorId;

    await prisma.$transaction(async (tx) => {
      await tx.store.update({
        where: { id: storeId },
        data: {
          isActive: status === 'APPROVED',
        },
      });

      if (vendorId) {
        await tx.vendor.update({
          where: { id: vendorId },
          data: {
            isActive: status !== 'BLOCKED',
            approvalStatus:
              status === 'APPROVED'
                ? 'VERIFIED'
                : status === 'REJECTED'
                ? 'REJECTED'
                : undefined,
          },
        });
        if (reason && status !== 'APPROVED') {
          await tx.vendorKyc.updateMany({
            where: { vendorId },
            data: {
              status: status === 'REJECTED' ? 'REJECTED' : undefined,
              rejectionReason: reason,
            },
          });
        }
      }
    });

    StoreService.clearCache();

    return { id: storeId, status };
  }

  async listVendorOwners(search?: string) {
    const where = search
      ? {
          OR: [
            { fullName: { contains: search, mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
            { phone: { contains: search, mode: 'insensitive' as const } },
            { businessName: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const owners = await prisma.vendor.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        kyc: true,
        store: true,
        _count: { select: { stores: true } },
      },
    });

    return {
      owners: owners.map((v) => ({
        id: v.id,
        name: v.fullName || v.businessName || 'Vendor Owner',
        email: v.email || '—',
        mobile: v.phone,
        city: v.store?.city || '—',
        state: 'India',
        pincode: v.store?.pincode || '—',
        mainAddress: v.store?.addressText || '—',
        completeAddress: v.store?.addressText || '—',
        gstinNumber: v.kyc?.gstinNumber || '',
        panNumber: v.kyc?.panNumber || '',
        aadhaarNumber: v.kyc?.aadhaarNumber || '',
        storeCount: Math.max(v._count.stores, v.store ? 1 : 0),
        isActive: v.isActive,
        isApproved: v.approvalStatus === 'VERIFIED',
      })),
      total: owners.length,
      totalPages: 1,
    };
  }

  async createVendorOwner(input: {
    name: string;
    email?: string;
    mobile: string;
    businessName?: string;
  }) {
    const existing = await prisma.vendor.findUnique({ where: { phone: input.mobile } });
    if (existing) {
      throw new ConflictError('A vendor owner with this mobile number already exists');
    }
    const created = await prisma.vendor.create({
      data: {
        fullName: input.name,
        email: input.email,
        phone: input.mobile,
        businessName: input.businessName || input.name,
        onboardingStep: 'REGISTERED',
      },
    });
    return created;
  }

  async updateVendorOwner(
    id: string,
    input: {
      name?: string;
      email?: string;
      mobile?: string;
      isActive?: boolean;
      isApproved?: boolean;
    }
  ) {
    const existing = await prisma.vendor.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Vendor owner not found');
    }
    return prisma.vendor.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { fullName: input.name } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.mobile !== undefined ? { phone: input.mobile } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.isApproved !== undefined
          ? { approvalStatus: input.isApproved ? 'VERIFIED' : 'PENDING' }
          : {}),
      },
    });
  }
}
