import { prisma } from '../../../../config/database';
import { NotFoundError } from '../../../../common/errors/app-error';

export class AdminSubscriptionsService {
  async listPlans() {
    const plans = await prisma.subscriptionPlan.findMany({
      orderBy: { price: 'asc' },
      include: { _count: { select: { subscriptions: true } } },
    });

    return plans.map((p) => ({
      id: p.id,
      name: p.name,
      type: p.type as 'MONTHLY' | 'QUARTERLY' | 'YEARLY',
      price: Number(p.price),
      description: p.description,
      isActive: p.isActive,
      subscriberCount: p._count.subscriptions,
    }));
  }

  async createPlan(input: {
    name: string;
    type: string;
    price: number;
    description: string;
    isActive: boolean;
  }) {
    const created = await prisma.subscriptionPlan.create({
      data: input,
    });
    return {
      id: created.id,
      name: created.name,
      type: created.type as 'MONTHLY' | 'QUARTERLY' | 'YEARLY',
      price: Number(created.price),
      description: created.description,
      isActive: created.isActive,
      subscriberCount: 0,
    };
  }

  async updatePlan(
    id: string,
    input: Partial<{
      name: string;
      type: string;
      price: number;
      description: string;
      isActive: boolean;
    }>
  ) {
    const existing = await prisma.subscriptionPlan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Subscription plan not found');

    const updated = await prisma.subscriptionPlan.update({
      where: { id },
      data: input,
    });
    return {
      id: updated.id,
      name: updated.name,
      type: updated.type as 'MONTHLY' | 'QUARTERLY' | 'YEARLY',
      price: Number(updated.price),
      description: updated.description,
      isActive: updated.isActive,
    };
  }

  async deletePlan(id: string) {
    const existing = await prisma.subscriptionPlan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Subscription plan not found');
    await prisma.subscriptionPlan.delete({ where: { id } });
    return { deletedId: id };
  }

  async listVendorSubscriptions() {
    const subs = await prisma.vendorSubscription.findMany({
      orderBy: { createdAt: 'desc' },
      include: { plan: { select: { name: true } } },
    });

    return subs.map((s) => ({
      id: s.id,
      vendorName: s.vendorName,
      ownerName: s.ownerName,
      planName: s.plan.name,
      amount: Number(s.amount),
      startDate: s.startDate,
      endDate: s.endDate,
      status: s.status as 'ACTIVE' | 'EXPIRED' | 'EXPIRING_SOON',
    }));
  }
}
