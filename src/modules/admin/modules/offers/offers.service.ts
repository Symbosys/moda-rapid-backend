import { prisma } from '../../../../config/database';
import { ConflictError, NotFoundError } from '../../../../common/errors/app-error';

export class AdminOffersService {
  async listOffers() {
    const coupons = await prisma.coupon.findMany({
      orderBy: { createdAt: 'desc' },
    });

    return coupons.map((c) => {
      const isPercentage = c.discountType.toUpperCase() === 'PERCENTAGE';
      const val = Number(c.discountValue);
      return {
        id: c.id,
        title: c.description || c.code,
        subtitle: `Min order ₹${Number(c.minOrderAmount)}`,
        badgeText: isPercentage ? `${val}% OFF` : `₹${val} OFF`,
        type: c.code.startsWith('AUTO_') ? ('AUTOMATIC' as const) : ('COUPON' as const),
        discountType: isPercentage ? ('PERCENTAGE' as const) : ('FLAT' as const),
        discountValue: val,
        code: c.code.startsWith('AUTO_') ? '' : c.code,
        minOrderValue: Number(c.minOrderAmount),
        status: c.isActive ? ('ACTIVE' as const) : ('INACTIVE' as const),
        startDate: c.startsAt.toISOString().slice(0, 10),
        endDate: c.expiresAt.toISOString().slice(0, 10),
      };
    });
  }

  async createOffer(input: {
    title: string;
    subtitle: string;
    type: 'AUTOMATIC' | 'COUPON';
    discountType: 'PERCENTAGE' | 'FLAT';
    discountValue: number;
    code: string;
    minOrderValue: number;
    status: 'ACTIVE' | 'INACTIVE';
    startDate?: string;
    endDate?: string;
  }) {
    const code =
      input.type === 'COUPON' && input.code
        ? input.code.toUpperCase()
        : `AUTO_${Date.now().toString(36).toUpperCase()}`;

    const existing = await prisma.coupon.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictError(`Coupon code ${code} already exists`);
    }

    const startsAt = input.startDate ? new Date(input.startDate) : new Date();
    const expiresAt = input.endDate
      ? new Date(input.endDate)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const created = await prisma.coupon.create({
      data: {
        code,
        description: input.title,
        discountType: input.discountType,
        discountValue: input.discountValue,
        minOrderAmount: input.minOrderValue,
        startsAt,
        expiresAt,
        isActive: input.status === 'ACTIVE',
      },
    });

    return {
      id: created.id,
      title: created.description,
      subtitle: input.subtitle,
      badgeText:
        input.discountType === 'PERCENTAGE'
          ? `${input.discountValue}% OFF`
          : `₹${input.discountValue} OFF`,
      type: input.type,
      discountType: input.discountType,
      discountValue: Number(created.discountValue),
      code: created.code,
      minOrderValue: Number(created.minOrderAmount),
      status: created.isActive ? ('ACTIVE' as const) : ('INACTIVE' as const),
      startDate: created.startsAt.toISOString().slice(0, 10),
      endDate: created.expiresAt.toISOString().slice(0, 10),
    };
  }

  async updateOffer(
    id: string,
    input: Partial<{
      title: string;
      discountType: 'PERCENTAGE' | 'FLAT';
      discountValue: number;
      minOrderValue: number;
      status: 'ACTIVE' | 'INACTIVE';
      startDate?: string;
      endDate?: string;
    }>
  ) {
    const existing = await prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Offer not found');

    const updated = await prisma.coupon.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { description: input.title } : {}),
        ...(input.discountType !== undefined ? { discountType: input.discountType } : {}),
        ...(input.discountValue !== undefined ? { discountValue: input.discountValue } : {}),
        ...(input.minOrderValue !== undefined ? { minOrderAmount: input.minOrderValue } : {}),
        ...(input.status !== undefined ? { isActive: input.status === 'ACTIVE' } : {}),
        ...(input.startDate ? { startsAt: new Date(input.startDate) } : {}),
        ...(input.endDate ? { expiresAt: new Date(input.endDate) } : {}),
      },
    });

    return updated;
  }

  async deleteOffer(id: string) {
    const existing = await prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Offer not found');
    await prisma.coupon.delete({ where: { id } });
    return { deletedId: id };
  }
}
