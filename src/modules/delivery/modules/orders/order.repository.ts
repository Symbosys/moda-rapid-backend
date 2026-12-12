import {
  DeliveryWalletTxnStatus,
  DeliveryWalletTxnType,
  OrderStatusEnum,
  PaymentMethodType,
  PaymentStatus,
} from '@prisma/client';
import { prisma } from '../../../../config/database';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../../common/errors/app-error';
import { VALID_DELIVERY_TRANSITIONS } from '../../delivery.constants';
import { OrderWithDeliveryDetails } from '../../delivery.utils';

const ORDER_FULL_INCLUDE = {
  store: true,
  deliveryAddress: true,
  items: true,
  user: { select: { id: true, fullName: true, phoneNumber: true } },
  assignment: { include: { partner: true } },
};

export interface AcceptOrderPersistenceInput {
  orderId: string;
  partnerId: string;
  deliveryOtp: string;
  riderEarning: number;
  surgeBonus: number;
  pickupDistanceKm: number;
  dropDistanceKm: number;
}

export class DeliveryOrderRepository {
  async findOrderById(orderId: string): Promise<OrderWithDeliveryDetails | null> {
    return prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_FULL_INCLUDE,
    });
  }

  async findPartnerOrderHistory(
    partnerId: string,
    statusFilter?: string,
    limit = 30
  ): Promise<OrderWithDeliveryDetails[]> {
    const normalized = (statusFilter || '').trim().toUpperCase();

    if (normalized === 'UPCOMING' || normalized === 'READY_FOR_PICKUP') {
      return prisma.order.findMany({
        where: {
          orderStatus: {
            in: [
              OrderStatusEnum.ORDER_ACCEPTED,
              OrderStatusEnum.PREPARING_ORDER,
              OrderStatusEnum.READY_FOR_PICKUP,
            ],
          },
          assignment: { is: null },
          rejections: { none: { partnerId } },
        },
        include: ORDER_FULL_INCLUDE,
        orderBy: { placedAt: 'desc' },
        take: limit,
      });
    }

    const statusWhere =
      normalized === 'COMPLETED' || normalized === 'DELIVERED'
        ? { orderStatus: OrderStatusEnum.DELIVERED }
        : normalized === 'CANCELLED'
          ? { orderStatus: OrderStatusEnum.CANCELLED }
          : normalized === 'ACTIVE'
            ? {
                orderStatus: {
                  in: [
                    OrderStatusEnum.PARTNER_ASSIGNED,
                    OrderStatusEnum.PICKED_UP,
                    OrderStatusEnum.OUT_FOR_DELIVERY,
                  ],
                },
              }
            : {};

    return prisma.order.findMany({
      where: {
        ...statusWhere,
        assignment: { deliveryPartnerId: partnerId },
      },
      include: ORDER_FULL_INCLUDE,
      orderBy: { updatedAt: 'desc' },
      take: limit,
    });
  }

  async acceptOrderAtomic(
    input: AcceptOrderPersistenceInput
  ): Promise<OrderWithDeliveryDetails> {
    return prisma.$transaction(async (tx) => {
      const existingActive = await tx.orderAssignment.findFirst({
        where: {
          deliveryPartnerId: input.partnerId,
          order: {
            orderStatus: {
              in: [
                OrderStatusEnum.PARTNER_ASSIGNED,
                OrderStatusEnum.PICKED_UP,
                OrderStatusEnum.OUT_FOR_DELIVERY,
              ],
            },
          },
        },
      });

      if (existingActive) {
        throw new ConflictError(
          'You already have an active delivery in progress. Complete it before accepting another order.'
        );
      }

      const claimed = await tx.order.updateMany({
        where: {
          id: input.orderId,
          orderStatus: {
            in: [
              OrderStatusEnum.ORDER_ACCEPTED,
              OrderStatusEnum.PREPARING_ORDER,
              OrderStatusEnum.READY_FOR_PICKUP,
            ],
          },
          assignment: { is: null },
        },
        data: {
          orderStatus: OrderStatusEnum.PARTNER_ASSIGNED,
        },
      });

      if (claimed.count === 0) {
        const current = await tx.order.findUnique({
          where: { id: input.orderId },
          select: { id: true, orderStatus: true },
        });
        if (!current) {
          throw new NotFoundError(`Order '${input.orderId}' not found`);
        }
        throw new ConflictError(
          `Order '${input.orderId}' is no longer available (current status: ${current.orderStatus})`
        );
      }

      await tx.orderAssignment.create({
        data: {
          orderId: input.orderId,
          deliveryPartnerId: input.partnerId,
          status: 'ASSIGNED',
          deliveryOtp: input.deliveryOtp,
          riderEarning: input.riderEarning,
          surgeBonus: input.surgeBonus,
          pickupDistanceKm: input.pickupDistanceKm,
          dropDistanceKm: input.dropDistanceKm,
        },
      });

      await tx.deliveryPartner.update({
        where: { id: input.partnerId },
        data: { isAvailable: false },
      });

      const order = await tx.order.findUniqueOrThrow({
        where: { id: input.orderId },
        include: ORDER_FULL_INCLUDE,
      });

      await tx.deliveryNotification.create({
        data: {
          partnerId: input.partnerId,
          title: `Order #${order.id} Assigned`,
          message: `Head to ${order.store.name} to pick up ${order.items.length} item(s).`,
          category: 'order',
          orderId: order.id,
        },
      });

      return order;
    });
  }

  async recordOrderRejection(
    orderId: string,
    partnerId: string,
    reason?: string
  ): Promise<void> {
    await prisma.orderRejection.upsert({
      where: {
        orderId_partnerId: { orderId, partnerId },
      },
      create: {
        orderId,
        partnerId,
        reason: reason || 'Rider declined request',
      },
      update: {
        reason: reason || 'Rider declined request',
      },
    });
  }

  async advanceOrderStageAtomic(params: {
    orderId: string;
    partnerId: string;
    nextStatus: OrderStatusEnum;
    pickupOtp?: string;
    deliveryOtp?: string;
    proofPhotoUrl?: string;
    cancellationReason?: string;
  }): Promise<{
    order: OrderWithDeliveryDetails;
    riderPayout: number;
  }> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({
        where: { id: params.orderId },
        include: ORDER_FULL_INCLUDE,
      });

      if (!existing) {
        throw new NotFoundError(`Order '${params.orderId}' not found`);
      }

      if (!existing.assignment || existing.assignment.deliveryPartnerId !== params.partnerId) {
        throw new ForbiddenError('Order is not assigned to your partner account');
      }

      const allowedNext = VALID_DELIVERY_TRANSITIONS[existing.orderStatus] || [];
      if (!allowedNext.includes(params.nextStatus)) {
        throw new BadRequestError(
          `Cannot transition order from ${existing.orderStatus} to ${params.nextStatus}`
        );
      }

      if (params.nextStatus === OrderStatusEnum.PICKED_UP) {
        const expectedPickupOtp = (existing.pickupOtp || '').trim();
        if (expectedPickupOtp.length > 0) {
          const providedPickupOtp = (params.pickupOtp || '').trim();
          if (!providedPickupOtp || providedPickupOtp !== expectedPickupOtp) {
            throw new BadRequestError('Invalid 4-digit store pickup OTP');
          }
        }
      }

      if (params.nextStatus === OrderStatusEnum.DELIVERED) {
        const providedOtp = (params.deliveryOtp || '').trim();
        const expectedOtp = (
          existing.deliveryOtp ||
          existing.assignment.deliveryOtp ||
          ''
        ).trim();
        if (!providedOtp || providedOtp !== expectedOtp) {
          throw new BadRequestError('Invalid customer 4-digit delivery OTP');
        }
      }

      const riderPayout =
        Number(existing.assignment.riderEarning) +
        Number(existing.assignment.surgeBonus);

      await tx.order.update({
        where: { id: params.orderId },
        data: {
          orderStatus: params.nextStatus,
          ...(params.nextStatus === OrderStatusEnum.DELIVERED ? { isPaid: true } : {}),
          ...(params.nextStatus === OrderStatusEnum.CANCELLED && params.cancellationReason
            ? { cancellationReason: params.cancellationReason }
            : {}),
        },
      });

      await tx.orderAssignment.update({
        where: { orderId: params.orderId },
        data: {
          status: params.nextStatus,
          ...(params.nextStatus === OrderStatusEnum.PICKED_UP
            ? { pickedUpAt: new Date() }
            : {}),
          ...(params.nextStatus === OrderStatusEnum.DELIVERED
            ? {
                deliveredAt: new Date(),
                ...(params.proofPhotoUrl ? { proofPhotoUrl: params.proofPhotoUrl } : {}),
              }
            : {}),
        },
      });

      if (params.nextStatus === OrderStatusEnum.DELIVERED) {
        if (existing.paymentMethod === PaymentMethodType.COD) {
          await tx.payment.updateMany({
            where: { orderId: params.orderId },
            data: {
              codCollectionStatus: 'COLLECTED',
              status: PaymentStatus.SUCCESS,
            },
          });
        }

        await tx.deliveryPartner.update({
          where: { id: params.partnerId },
          data: { isAvailable: true },
        });

        const wallet = await tx.deliveryWallet.upsert({
          where: { partnerId: params.partnerId },
          create: {
            partnerId: params.partnerId,
            availableBalance: riderPayout,
            totalEarned: riderPayout,
            todayEarnings: riderPayout,
          },
          update: {
            availableBalance: { increment: riderPayout },
            totalEarned: { increment: riderPayout },
            todayEarnings: { increment: riderPayout },
          },
        });

        await tx.deliveryWalletTransaction.create({
          data: {
            walletId: wallet.id,
            partnerId: params.partnerId,
            orderId: params.orderId,
            type: DeliveryWalletTxnType.EARNING,
            status: DeliveryWalletTxnStatus.COMPLETED,
            title: `Order #${params.orderId} Payout`,
            subtitle: `Base ₹${Number(existing.assignment.riderEarning)}${
              Number(existing.assignment.surgeBonus) > 0
                ? ` + Surge ₹${Number(existing.assignment.surgeBonus)}`
                : ''
            } • ${existing.paymentMethod === 'COD' ? 'COD Settled' : 'Prepaid'}`,
            amount: riderPayout,
            isCredit: true,
            referenceNumber: `DLV-${params.orderId}`,
          },
        });

        await tx.deliveryNotification.create({
          data: {
            partnerId: params.partnerId,
            title: `Order #${params.orderId} Settled`,
            message: `₹${riderPayout.toFixed(2)} has been credited to your ModaRappid Partner Wallet.`,
            category: 'payout',
            orderId: params.orderId,
          },
        });
      } else if (params.nextStatus === OrderStatusEnum.CANCELLED) {
        await tx.deliveryPartner.update({
          where: { id: params.partnerId },
          data: { isAvailable: true },
        });
      }

      const updated = await tx.order.findUniqueOrThrow({
        where: { id: params.orderId },
        include: ORDER_FULL_INCLUDE,
      });

      return { order: updated, riderPayout };
    });
  }
}
