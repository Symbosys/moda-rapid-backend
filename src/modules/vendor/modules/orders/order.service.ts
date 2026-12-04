import { OrderStatusEnum } from '@prisma/client';
import { OrderStatusStepMap, OrderStatusType } from '../../../../common/constants/order-status';
import { BadRequestError, NotFoundError } from '../../../../common/errors/app-error';
import { logger } from '../../../../common/utils/logger';
import { TrackingGateway } from '../../../tracking/tracking.gateway';
import { VendorRepository } from '../../vendor.repository';
import { VendorWalletService } from '../wallet/wallet.service';
import { VendorNotificationService } from '../notifications/notification.service';
import { VendorOrderRepository } from './order.repository';
import { UpdateVendorOrderStatusInput, VendorOrderQueryInput } from './order.validator';

type VendorOrderRecord = Record<string, unknown> & {
  orderStatus?: string;
  placedAt?: string | Date;
  totalAmount?: unknown;
  items?: Array<{ productName?: string; quantity?: number; totalPrice?: number }>;
};

export class VendorOrderService {
  constructor(
    private readonly orderRepo: VendorOrderRepository = new VendorOrderRepository(),
    private readonly vendorRepo: VendorRepository = new VendorRepository(),
    private readonly walletService: VendorWalletService = new VendorWalletService(),
    private readonly notificationService: VendorNotificationService = new VendorNotificationService()
  ) {}

  private async resolveStoreId(vendorId: string, queryStoreId?: string): Promise<string | null> {
    if (queryStoreId && queryStoreId.trim().length > 0) {
      return queryStoreId.trim();
    }
    const vendor = await this.vendorRepo.findById(vendorId);
    return vendor?.storeId || null;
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
      orders = (await this.orderRepo.findByStoreId(storeId, normalizedStatus)) as unknown as VendorOrderRecord[];
    } catch (e) {
      logger.warn(`PostgreSQL vendor orders query warning for store ${storeId}: ${(e as Error)?.message || e}`);
      return [];
    }

    if (query?.dateFilter && query.dateFilter !== 'all') {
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

      orders = orders.filter((o) => {
        const placed = new Date(String(o.placedAt));
        return placed >= start && placed <= end;
      });
    }

    return orders;
  }

  async getVendorOrders(vendorId: string, query: VendorOrderQueryInput) {
    const storeId = await this.resolveStoreId(vendorId, query.storeId);
    if (!storeId) {
      return [];
    }

    const all = await this.getStoreOrders(storeId, query.status, query);
    const offset = (query.page - 1) * query.limit;
    return all.slice(offset, offset + query.limit);
  }

  async getOrderDetails(vendorId: string, orderId: string, queryStoreId?: string) {
    const storeId = await this.resolveStoreId(vendorId, queryStoreId);
    if (!storeId) {
      throw new BadRequestError('Vendor has not registered a store yet.');
    }

    try {
      const order = await this.orderRepo.findById(orderId, storeId);
      if (order) return order;
    } catch {
      // ignore and throw NotFoundError below
    }

    throw new NotFoundError(`Order '${orderId}' not found for store '${storeId}'`);
  }

  async updateOrderStatus(
    vendorId: string,
    orderId: string,
    input: UpdateVendorOrderStatusInput,
    queryStoreId?: string
  ) {
    const storeId = await this.resolveStoreId(vendorId, queryStoreId);
    if (!storeId) {
      throw new BadRequestError('Vendor has not registered a store yet.');
    }

    const existing = await this.orderRepo.findById(orderId, storeId);
    if (!existing) {
      throw new NotFoundError(`Order '${orderId}' not found for your store`);
    }

    const updated = await this.orderRepo.updateStatus(
      orderId,
      input.status as OrderStatusEnum
    );

    const stepMeta = OrderStatusStepMap[input.status as OrderStatusType];
    if (stepMeta) {
      TrackingGateway.emitOrderStatusUpdate(orderId, input.status, stepMeta.stepIndex);
    }

    if (input.status === 'DELIVERED') {
      const payoutAmount = Number(existing.subtotal || existing.totalAmount || 0);
      if (payoutAmount > 0) {
        await this.walletService.creditOrderEarning(
          vendorId,
          orderId,
          payoutAmount,
          `Payout for order #${orderId}`
        );
      }
    } else {
      await this.notificationService.createNotification({
        vendorId,
        title: `Order #${orderId} Updated`,
        message: `Order status changed to ${stepMeta?.label || input.status}.`,
        type: 'order',
        orderId,
      });
    }

    return updated;
  }
}
