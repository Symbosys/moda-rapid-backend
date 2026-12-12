import { DeliveryKycStatus, OrderStatusEnum } from '@prisma/client';
import { prisma } from '../../../../config/database';
import { OrderStatusStepMap, OrderStatusType } from '../../../../common/constants/order-status';
import { BadRequestError, NotFoundError } from '../../../../common/errors/app-error';
import { logger } from '../../../../common/utils/logger';
import { PushNotificationService } from '../../../../common/services/push-notification.service';
import { TrackingGateway } from '../../../tracking/tracking.gateway';
import {
  OrderWithDeliveryDetails,
  toDeliveryOrderTaskDto,
} from '../../../delivery/delivery.utils';
import { VendorRepository } from '../../vendor.repository';
import { VendorWalletService } from '../wallet/wallet.service';
import { VendorNotificationService } from '../notifications/notification.service';
import { VendorOrderRepository } from './order.repository';
import { UpdateVendorOrderStatusInput, VendorOrderQueryInput } from './order.validator';

type VendorOrderRecord = Record<string, unknown> & {
  id?: string;
  orderStatus?: string;
  placedAt?: string | Date;
  totalAmount?: unknown;
  items?: Array<{ productName?: string; quantity?: number; totalPrice?: number }>;
  user?: { fullName?: string | null; phoneNumber?: string | null } | null;
  deliveryAddress?: { contactPhone?: string | null } | null;
  store?: { id?: string; name?: string | null } | null;
  storeId?: string;
  assignment?: {
    partner?: {
      id?: string;
      name?: string | null;
      phone?: string | null;
      vehicleNumber?: string | null;
    } | null;
  } | null;
};

const VALID_VENDOR_TRANSITIONS: Record<string, string[]> = {
  ORDER_PLACED: ['ORDER_ACCEPTED', 'CANCELLED'],
  ORDER_ACCEPTED: ['PREPARING_ORDER', 'CANCELLED'],
  PREPARING_ORDER: ['READY_FOR_PICKUP', 'CANCELLED'],
};

export class VendorOrderService {
  constructor(
    private readonly orderRepo: VendorOrderRepository = new VendorOrderRepository(),
    private readonly vendorRepo: VendorRepository = new VendorRepository(),
    private readonly walletService: VendorWalletService = new VendorWalletService(),
    private readonly notificationService: VendorNotificationService = new VendorNotificationService()
  ) {}

  private formatOrderRecord(raw: VendorOrderRecord): VendorOrderRecord {
    const { deliveryOtp: _hiddenDeliveryOtp, ...safeRaw } = raw;
    const customerName =
      (raw.customerName as string | undefined) ||
      raw.user?.fullName ||
      raw.user?.phoneNumber ||
      raw.deliveryAddress?.contactPhone ||
      'Customer';

    const partner = raw.assignment?.partner;

    return {
      ...safeRaw,
      pickupOtp: (raw.pickupOtp as string | undefined) ?? '',
      orderNumber: (raw.orderNumber as string | undefined) || raw.id,
      storeId: raw.storeId || raw.store?.id,
      storeName: (raw.storeName as string | undefined) || raw.store?.name || undefined,
      customerName,
      customer: raw.customer || raw.user || undefined,
      assignedPartner: partner
        ? {
            id: partner.id,
            name: partner.name || 'Delivery Partner',
            phone: partner.phone || '',
            vehicleNumber: partner.vehicleNumber || '',
          }
        : undefined,
    };
  }

  private async getVendorOwnedStoreIds(vendorId: string): Promise<string[]> {
    const [ownedStores, vendor] = await Promise.all([
      prisma.store.findMany({
        where: { vendorId },
        select: { id: true },
      }),
      this.vendorRepo.findById(vendorId),
    ]);

    const ids = new Set<string>(ownedStores.map((s) => s.id));
    if (vendor?.storeId) {
      ids.add(vendor.storeId);
    }
    return Array.from(ids);
  }

  private filterByDate(
    orders: VendorOrderRecord[],
    query?: Partial<VendorOrderQueryInput>
  ): VendorOrderRecord[] {
    if (!query?.dateFilter || query.dateFilter === 'all') {
      return orders;
    }

    const now = new Date();
    let start: Date;
    let end: Date = now;

    if (query.dateFilter === 'today') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (query.dateFilter === '7d') {
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (query.dateFilter === '30d') {
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (query.dateFilter === 'custom' && query.startDate && query.endDate) {
      start = new Date(query.startDate);
      end = new Date(query.endDate);
    } else {
      start = new Date(0);
    }

    return orders.filter((o) => {
      const placed = new Date(String(o.placedAt));
      return placed >= start && placed <= end;
    });
  }

  async getStoreOrders(
    storeId: string,
    status?: string,
    query?: Partial<VendorOrderQueryInput>
  ): Promise<VendorOrderRecord[]> {
    const normalizedStatus =
      status && status.toUpperCase() !== 'ALL' ? status.toUpperCase() : undefined;

    let orders: VendorOrderRecord[] = [];
    try {
      const rawOrders = (await this.orderRepo.findByStoreId(
        storeId,
        normalizedStatus
      )) as unknown as VendorOrderRecord[];
      orders = rawOrders.map((o) => this.formatOrderRecord(o));
    } catch (e) {
      logger.warn(`PostgreSQL vendor orders query warning for store ${storeId}: ${(e as Error)?.message || e}`);
      return [];
    }

    return this.filterByDate(orders, query);
  }

  async getVendorOrders(vendorId: string, query: VendorOrderQueryInput) {
    const ownedStoreIds = await this.getVendorOwnedStoreIds(vendorId);
    if (ownedStoreIds.length === 0) {
      return [];
    }

    const requestedStore = query.storeId?.trim();
    const targetStoreIds =
      requestedStore && requestedStore.toUpperCase() !== 'ALL'
        ? ownedStoreIds.includes(requestedStore)
          ? [requestedStore]
          : []
        : ownedStoreIds;

    if (targetStoreIds.length === 0) {
      return [];
    }

    const normalizedStatus =
      query.status && query.status.toUpperCase() !== 'ALL'
        ? query.status.toUpperCase()
        : undefined;

    let orders: VendorOrderRecord[] = [];
    try {
      const rawOrders = (await this.orderRepo.findByStoreIds(
        targetStoreIds,
        normalizedStatus
      )) as unknown as VendorOrderRecord[];
      orders = rawOrders.map((o) => this.formatOrderRecord(o));
    } catch (e) {
      logger.warn(`PostgreSQL vendor orders query warning for vendor ${vendorId}: ${(e as Error)?.message || e}`);
      return [];
    }

    const filtered = this.filterByDate(orders, query);
    const offset = (query.page - 1) * query.limit;
    return filtered.slice(offset, offset + query.limit);
  }

  async getOrderDetails(vendorId: string, orderId: string, queryStoreId?: string) {
    const ownedStoreIds = await this.getVendorOwnedStoreIds(vendorId);
    if (ownedStoreIds.length === 0) {
      throw new BadRequestError('Vendor has not registered a store yet.');
    }

    const allowedStoreIds =
      queryStoreId && queryStoreId.trim().length > 0 && ownedStoreIds.includes(queryStoreId.trim())
        ? [queryStoreId.trim()]
        : ownedStoreIds;

    try {
      const order = await this.orderRepo.findById(orderId, allowedStoreIds);
      if (order) return this.formatOrderRecord(order as unknown as VendorOrderRecord);
    } catch {
      // ignore and throw NotFoundError below
    }

    throw new NotFoundError(`Order '${orderId}' not found for your store`);
  }

  async updateOrderStatus(
    vendorId: string,
    orderId: string,
    input: UpdateVendorOrderStatusInput,
    queryStoreId?: string
  ) {
    const ownedStoreIds = await this.getVendorOwnedStoreIds(vendorId);
    if (ownedStoreIds.length === 0) {
      throw new BadRequestError('Vendor has not registered a store yet.');
    }

    const allowedStoreIds =
      queryStoreId && queryStoreId.trim().length > 0 && ownedStoreIds.includes(queryStoreId.trim())
        ? [queryStoreId.trim()]
        : ownedStoreIds;

    const existing = await this.orderRepo.findById(orderId, allowedStoreIds);
    if (!existing) {
      throw new NotFoundError(`Order '${orderId}' not found for your store`);
    }

    const currentStatus = String(existing.orderStatus || '').toUpperCase();
    const allowedNext = VALID_VENDOR_TRANSITIONS[currentStatus] || [];
    if (!allowedNext.includes(input.status)) {
      throw new BadRequestError(
        currentStatus === 'READY_FOR_PICKUP' ||
          currentStatus === 'PARTNER_ASSIGNED' ||
          currentStatus === 'PICKED_UP' ||
          currentStatus === 'OUT_FOR_DELIVERY'
          ? 'Delivery stages must be completed by the assigned delivery partner using OTP verification.'
          : `Invalid vendor order transition from ${currentStatus} to ${input.status}`
      );
    }

    const updated = await this.orderRepo.updateStatus(
      orderId,
      input.status as OrderStatusEnum
    );

    const stepMeta = OrderStatusStepMap[input.status as OrderStatusType];
    if (stepMeta) {
      TrackingGateway.emitOrderStatusUpdate(orderId, input.status, stepMeta.stepIndex);
    }
    const resolvedStoreId = existing.storeId || allowedStoreIds[0];
    if (resolvedStoreId) {
      TrackingGateway.emitStoreOrderEvent(resolvedStoreId, {
        orderId,
        status: input.status,
      });
    }

        if (input.status === OrderStatusEnum.ORDER_ACCEPTED || input.status === OrderStatusEnum.READY_FOR_PICKUP) {
      await this.dispatchOrderToOnlineRiders(orderId);
    }

    await this.notificationService.createNotification({
      vendorId,
      title: `Order #${orderId} Updated`,
      message: `Order status changed to ${stepMeta?.label || input.status}.`,
      type: 'order',
      orderId,
    });

    if (existing.userId) {
      const customerMessages: Record<string, { title: string; body: string }> = {
        ORDER_ACCEPTED: {
          title: 'Order Accepted! 🛍️',
          body: `${existing.store?.name || 'Store'} accepted your order #${orderId}.`,
        },
        PREPARING_ORDER: {
          title: 'Packing Your Clothes 🏷️',
          body: `Your order #${orderId} is being packed for 30-min delivery.`,
        },
        READY_FOR_PICKUP: {
          title: 'Order Packed & Ready 📦',
          body: `Order #${orderId} is packed and waiting for a delivery partner.`,
        },
        CANCELLED: {
          title: 'Order Cancelled ⚠️',
          body: `Your order #${orderId} was cancelled by the store.`,
        },
      };
      const alert = customerMessages[input.status];
      if (alert) {
        await PushNotificationService.sendToCustomer({
          userId: existing.userId,
          title: alert.title,
          body: alert.body,
          orderId,
          status: input.status,
          type: 'ORDER',
        });
      }
    }

    return this.formatOrderRecord(updated as unknown as VendorOrderRecord);
  }

  private async dispatchOrderToOnlineRiders(orderId: string): Promise<void> {
    try {
      const fullOrder = (await prisma.order.findUnique({
        where: { id: orderId },
        include: {
          store: true,
          deliveryAddress: true,
          items: true,
          user: { select: { id: true, fullName: true, phoneNumber: true } },
          assignment: { include: { partner: true } },
        },
      })) as OrderWithDeliveryDetails | null;

      if (!fullOrder || fullOrder.assignment) {
        return;
      }

      const rejections = await prisma.orderRejection.findMany({
        where: { orderId },
        select: { partnerId: true },
      });
      const rejectedIds = rejections.map((r) => r.partnerId);

      const candidates = await prisma.deliveryPartner.findMany({
        where: {
          isOnline: true,
          isAvailable: true,
          kycStatus: DeliveryKycStatus.VERIFIED,
          ...(rejectedIds.length > 0 ? { id: { notIn: rejectedIds } } : {}),
        },
        take: 20,
      });

      for (const partner of candidates) {
        const dto = toDeliveryOrderTaskDto(
          fullOrder,
          partner.latitude,
          partner.longitude
        );
        TrackingGateway.emitDispatchOffer(
          partner.id,
          dto as unknown as Record<string, unknown>
        );

        const offerTitle = 'New Pickup Order! 🛵';
        const offerBody = `${fullOrder.store.name} → ${fullOrder.deliveryAddress.area} • Earn ₹${Math.round(dto.riderEarning + dto.surgeBonus)}`;
        await prisma.deliveryNotification
          .create({
            data: {
              partnerId: partner.id,
              title: offerTitle,
              message: offerBody,
              category: 'order',
              orderId,
            },
          })
          .catch(() => null);

        await PushNotificationService.sendToDeliveryPartner({
          partnerId: partner.id,
          title: offerTitle,
          body: offerBody,
          orderId,
          type: 'DISPATCH_OFFER',
          extraData: {
            storeName: fullOrder.store.name,
            dropArea: fullOrder.deliveryAddress.area,
            payout: String(Math.round(dto.riderEarning + dto.surgeBonus)),
          },
        });
      }

      if (candidates.length > 0) {
        logger.info(
          `Dispatched ${fullOrder.orderStatus} order ${orderId} to ${candidates.length} online rider(s)`
        );
      }
    } catch (err) {
      logger.warn(
        `Unable to broadcast dispatch offer for order ${orderId}: ${(err as Error).message}`
      );
    }
  }
}
