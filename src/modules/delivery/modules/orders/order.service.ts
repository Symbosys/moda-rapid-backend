import { DeliveryKycStatus, OrderStatusEnum } from '@prisma/client';
import { OrderStatusStepMap, OrderStatusType } from '../../../../common/constants/order-status';
import { ForbiddenError, NotFoundError } from '../../../../common/errors/app-error';
import { PushNotificationService } from '../../../../common/services/push-notification.service';
import { CryptoUtil } from '../../../../common/utils/crypto';
import { logger } from '../../../../common/utils/logger';
import { TrackingGateway } from '../../../tracking/tracking.gateway';
import { DispatchService } from '../../dispatch.service';
import { VendorNotificationService } from '../../../vendor/modules/notifications/notification.service';
import { VendorWalletService } from '../../../vendor/modules/wallet/wallet.service';
import { DeliveryRepository } from '../../delivery.repository';
import {
  calculateDefaultRiderEarning,
  calculateDistanceKm,
  DeliveryOrderTaskDto,
  toDeliveryOrderTaskDto,
} from '../../delivery.utils';
import { DeliveryOrderRepository } from './order.repository';
import {
  DeliveryOrdersQueryInput,
  UpdateDeliveryOrderStatusInput,
} from './order.validator';

export class DeliveryOrderService {
  constructor(
    private readonly orderRepo: DeliveryOrderRepository = new DeliveryOrderRepository(),
    private readonly deliveryRepo: DeliveryRepository = new DeliveryRepository(),
    private readonly vendorWalletService: VendorWalletService = new VendorWalletService(),
    private readonly vendorNotificationService: VendorNotificationService = new VendorNotificationService()
  ) {}

  async getAvailableOrders(partnerId: string): Promise<DeliveryOrderTaskDto[]> {
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner account not found');
    }

    const orders = await this.deliveryRepo.findAvailableOrdersForPartner(
      partnerId,
      20,
      partner.latitude,
      partner.longitude,
      partner.cityZone
    );
    TrackingGateway.touchPartnerHeartbeat(partnerId);
    return orders.map((o) =>
      toDeliveryOrderTaskDto(o, partner.latitude, partner.longitude)
    );
  }

  async getOrders(
    partnerId: string,
    query: DeliveryOrdersQueryInput
  ): Promise<DeliveryOrderTaskDto[]> {
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner account not found');
    }

    const orders = await this.orderRepo.findPartnerOrderHistory(
      partnerId,
      query.status,
      query.limit
    );
    return orders.map((o) =>
      toDeliveryOrderTaskDto(o, partner.latitude, partner.longitude)
    );
  }

  async getOrderDetails(
    partnerId: string,
    orderId: string
  ): Promise<DeliveryOrderTaskDto> {
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner account not found');
    }

    const order = await this.orderRepo.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError(`Order '${orderId}' not found`);
    }

    if (
      order.assignment &&
      order.assignment.deliveryPartnerId !== partnerId
    ) {
      throw new ForbiddenError('Order is assigned to another delivery partner');
    }

    return toDeliveryOrderTaskDto(order, partner.latitude, partner.longitude);
  }

  async acceptOrder(
    partnerId: string,
    orderId: string
  ): Promise<DeliveryOrderTaskDto> {
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner account not found');
    }

    if (partner.kycStatus !== DeliveryKycStatus.VERIFIED) {
      throw new ForbiddenError(
        'Complete KYC verification before accepting orders',
        { code: 'KYC_NOT_VERIFIED' }
      );
    }

    if (!partner.isOnline) {
      throw new ForbiddenError('Please go Online first to accept orders');
    }

    const targetOrder = await this.orderRepo.findOrderById(orderId);
    if (!targetOrder) {
      throw new NotFoundError(`Order '${orderId}' not found`);
    }

    const pickupDistanceKm = calculateDistanceKm(
      partner.latitude,
      partner.longitude,
      targetOrder.store.latitude,
      targetOrder.store.longitude,
      1.2
    );
    const dropDistanceKm = calculateDistanceKm(
      targetOrder.store.latitude,
      targetOrder.store.longitude,
      targetOrder.deliveryAddress.latitude,
      targetOrder.deliveryAddress.longitude,
      2.4
    );
    const riderEarning = calculateDefaultRiderEarning(dropDistanceKm);
    const deliveryOtp =
      targetOrder.deliveryOtp && targetOrder.deliveryOtp.trim().length > 0
        ? targetOrder.deliveryOtp.trim()
        : CryptoUtil.generateNumericOtp(4);

    const assignedOrder = await this.orderRepo.acceptOrderAtomic({
      orderId,
      partnerId,
      deliveryOtp,
      riderEarning,
      surgeBonus: 0,
      pickupDistanceKm,
      dropDistanceKm,
    });

    // Immediately cancel wave timers and dismiss stale popups for all other offered riders
    DispatchService.onOrderClaimed(orderId, partnerId);
    TrackingGateway.touchPartnerHeartbeat(partnerId);

    const stepMeta = OrderStatusStepMap[OrderStatusEnum.PARTNER_ASSIGNED];
    TrackingGateway.emitOrderStatusUpdate(
      orderId,
      OrderStatusEnum.PARTNER_ASSIGNED,
      stepMeta.stepIndex
    );
    TrackingGateway.emitStoreOrderEvent(assignedOrder.storeId, {
      orderId,
      status: OrderStatusEnum.PARTNER_ASSIGNED,
      stepIndex: stepMeta.stepIndex,
    });

    if (assignedOrder.store.vendorId) {
      try {
        await this.vendorNotificationService.createNotification({
          vendorId: assignedOrder.store.vendorId,
          title: `Rider Assigned for #${orderId}`,
          message: `${partner.name || 'Delivery Partner'} is on the way to pick up the order.`,
          type: 'order',
          orderId,
        });
      } catch (err) {
        logger.warn(
          `Non-fatal vendor notification failure on rider accept: ${(err as Error)?.message}`
        );
      }
    }

    if (assignedOrder.userId) {
      await PushNotificationService.sendToCustomer({
        userId: assignedOrder.userId,
        title: 'Delivery Partner Assigned 🛵',
        body: `${partner.name || 'Rider'} is heading to ${assignedOrder.store.name} to pick up order #${orderId}.`,
        orderId,
        status: OrderStatusEnum.PARTNER_ASSIGNED,
        type: 'ORDER',
      });
    }

    return toDeliveryOrderTaskDto(
      assignedOrder,
      partner.latitude,
      partner.longitude
    );
  }

  async rejectOrder(
    partnerId: string,
    orderId: string,
    reason?: string
  ): Promise<{ orderId: string; rejected: boolean }> {
    const order = await this.orderRepo.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError(`Order '${orderId}' not found`);
    }

    await this.orderRepo.recordOrderRejection(orderId, partnerId, reason);
    // Advance dispatch wave immediately if all riders in the current wave declined
    DispatchService.onOrderRejected(orderId, partnerId);
    return { orderId, rejected: true };
  }

  async updateOrderStatus(
    partnerId: string,
    orderId: string,
    input: UpdateDeliveryOrderStatusInput
  ): Promise<DeliveryOrderTaskDto> {
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner account not found');
    }

    const nextStatus = input.status as OrderStatusEnum;
    const { order: updatedOrder } = await this.orderRepo.advanceOrderStageAtomic({
      orderId,
      partnerId,
      nextStatus,
      pickupOtp: input.pickupOtp,
      deliveryOtp: input.deliveryOtp,
      proofPhotoUrl: input.proofPhotoPath,
      cancellationReason: input.cancellationReason,
    });

    const stepMeta = OrderStatusStepMap[nextStatus as OrderStatusType];
    if (nextStatus === OrderStatusEnum.CANCELLED) {
      DispatchService.onOrderCancelled(orderId);
    }
    if (stepMeta) {
      TrackingGateway.emitOrderStatusUpdate(
        orderId,
        nextStatus,
        stepMeta.stepIndex
      );
      TrackingGateway.emitStoreOrderEvent(updatedOrder.storeId, {
        orderId,
        status: nextStatus,
        stepIndex: stepMeta.stepIndex,
      });
    }

    if (updatedOrder.userId) {
      const stageMessages: Partial<
        Record<OrderStatusEnum, { title: string; body: string }>
      > = {
        PICKED_UP: {
          title: 'Order Picked Up 📦',
          body: `${partner.name || 'Your rider'} picked up your fashion order #${orderId}.`,
        },
        OUT_FOR_DELIVERY: {
          title: 'Out for 30-Min Delivery! ⚡',
          body: `${partner.name || 'Your rider'} is on the way with order #${orderId}. Keep Delivery OTP ready.`,
        },
        DELIVERED: {
          title: 'Order Delivered! ✨',
          body: `Your ModaRappid order #${orderId} has been delivered cleanly. Thank you for shopping with us!`,
        },
        CANCELLED: {
          title: 'Order Cancelled ⚠️',
          body: `Order #${orderId} was cancelled.`,
        },
      };

      const msg = stageMessages[nextStatus];
      if (msg) {
        await PushNotificationService.sendToCustomer({
          userId: updatedOrder.userId,
          title: msg.title,
          body: msg.body,
          orderId,
          status: nextStatus,
          type: 'ORDER',
        });
      }
    }

    if (nextStatus === OrderStatusEnum.DELIVERED && updatedOrder.store.vendorId) {
      const vendorSettlement = Number(
        updatedOrder.subtotal || updatedOrder.totalAmount || 0
      );
      if (vendorSettlement > 0) {
        try {
          await this.vendorWalletService.creditOrderEarning(
            updatedOrder.store.vendorId,
            orderId,
            vendorSettlement,
            `Delivered by ${partner.name || 'Rider'} (#${orderId})`
          );
        } catch (err) {
          logger.warn(
            `Non-fatal vendor wallet credit failure on delivery: ${(err as Error)?.message}`
          );
        }
      }
    }

    return toDeliveryOrderTaskDto(
      updatedOrder,
      partner.latitude,
      partner.longitude
    );
  }
}
