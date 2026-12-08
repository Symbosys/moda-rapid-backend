import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { DeliveryOrderService } from './order.service';
import { DeliveryOrdersQueryInput } from './order.validator';

export class DeliveryOrderController {
  constructor(
    private readonly orderService: DeliveryOrderService = new DeliveryOrderService()
  ) {}

  private getPartnerId(req: Request): string {
    return req.user!.partnerId || req.user!.userId;
  }

  private getOrderId(req: Request): string {
    const raw = req.params.orderId;
    return Array.isArray(raw) ? raw[0] : raw;
  }

  getAvailableOrders = async (req: Request, res: Response): Promise<void> => {
    const orders = await this.orderService.getAvailableOrders(this.getPartnerId(req));
    ApiResponse.success(
      res,
      orders,
      'Available pickup orders retrieved successfully',
      HttpStatus.OK
    );
  };

  getOrders = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as DeliveryOrdersQueryInput;
    const orders = await this.orderService.getOrders(this.getPartnerId(req), query);
    ApiResponse.success(
      res,
      orders,
      'Rider orders retrieved successfully',
      HttpStatus.OK
    );
  };

  getOrderDetails = async (req: Request, res: Response): Promise<void> => {
    const order = await this.orderService.getOrderDetails(
      this.getPartnerId(req),
      this.getOrderId(req)
    );
    ApiResponse.success(
      res,
      order,
      'Order details retrieved successfully',
      HttpStatus.OK
    );
  };

  acceptOrder = async (req: Request, res: Response): Promise<void> => {
    const order = await this.orderService.acceptOrder(
      this.getPartnerId(req),
      this.getOrderId(req)
    );
    ApiResponse.success(
      res,
      order,
      'Order accepted and assigned to delivery partner',
      HttpStatus.OK
    );
  };

  rejectOrder = async (req: Request, res: Response): Promise<void> => {
    const result = await this.orderService.rejectOrder(
      this.getPartnerId(req),
      this.getOrderId(req),
      req.body?.reason
    );
    ApiResponse.success(
      res,
      result,
      'Order request declined cleanly',
      HttpStatus.OK
    );
  };

  updateOrderStatus = async (req: Request, res: Response): Promise<void> => {
    const updated = await this.orderService.updateOrderStatus(
      this.getPartnerId(req),
      this.getOrderId(req),
      req.body
    );
    ApiResponse.success(
      res,
      updated,
      `Order stage updated to ${updated.orderStatus}`,
      HttpStatus.OK
    );
  };
}
