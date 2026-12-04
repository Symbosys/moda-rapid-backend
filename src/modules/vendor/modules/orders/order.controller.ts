import { Request, Response } from 'express';
import { VendorOrderService } from './order.service';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { HttpStatus } from '../../../../common/constants/api-status';
import { VendorOrderQueryInput } from './order.validator';

export class VendorOrderController {
  constructor(private readonly orderService: VendorOrderService = new VendorOrderService()) {}

  getStoreOrders = async (req: Request, res: Response): Promise<void> => {
    const orders = await this.orderService.getVendorOrders(
      req.user!.userId,
      req.query as unknown as VendorOrderQueryInput
    );
    ApiResponse.success(res, orders, 'Vendor store orders fetched successfully', HttpStatus.OK);
  };

  getOrderDetails = async (req: Request, res: Response): Promise<void> => {
    const storeId = (req.query.storeId as string) || undefined;
    const order = await this.orderService.getOrderDetails(
      req.user!.userId,
      req.params.id,
      storeId
    );
    ApiResponse.success(res, order, 'Order details fetched successfully', HttpStatus.OK);
  };

  updateOrderStatus = async (req: Request, res: Response): Promise<void> => {
    const storeId = (req.query.storeId as string) || undefined;
    const updated = await this.orderService.updateOrderStatus(
      req.user!.userId,
      req.params.id,
      req.body,
      storeId
    );
    ApiResponse.success(res, updated, 'Order status updated successfully', HttpStatus.OK);
  };
}
