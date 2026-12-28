import { Request, Response } from 'express';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminOrdersService } from './orders.service';

export class AdminOrdersController {
  constructor(private readonly service: AdminOrdersService = new AdminOrdersService()) {}

  listOrders = asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as unknown as {
      page: number;
      limit: number;
      search?: string;
      status?: string;
      paymentStatus?: string;
      dateFilter?: string;
      sortOrder?: 'asc' | 'desc';
    };
    const result = await this.service.listOrders({
      page: Number(q.page) || 1,
      limit: Number(q.limit) || 10,
      search: q.search,
      status: q.status,
      paymentStatus: q.paymentStatus,
      dateFilter: q.dateFilter,
      sortOrder: q.sortOrder,
    });
    return ApiResponse.success(res, result, 'Orders fetched successfully');
  });

  getOrderById = asyncHandler(async (req: Request, res: Response) => {
    const order = await this.service.getOrderById(String(req.params.id));
    return ApiResponse.success(res, order, 'Order details fetched');
  });
}
