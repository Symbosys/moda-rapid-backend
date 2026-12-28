import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminPackingService } from './packing.service';

export class AdminPackingController {
  constructor(private readonly service: AdminPackingService = new AdminPackingService()) {}

  listProducts = asyncHandler(async (_req: Request, res: Response) => {
    const products = await this.service.listProducts();
    return ApiResponse.success(res, { products }, 'Packing bag products fetched');
  });

  createProduct = asyncHandler(async (req: Request, res: Response) => {
    const created = await this.service.createProduct(req.body);
    return ApiResponse.success(res, created, 'Packing bag product created', HttpStatus.CREATED);
  });

  deleteProduct = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.service.deleteProduct(String(req.params.id));
    return ApiResponse.success(res, result, 'Packing bag product deleted');
  });

  listOrders = asyncHandler(async (_req: Request, res: Response) => {
    const orders = await this.service.listOrders();
    return ApiResponse.success(res, { orders }, 'Packing bag orders fetched');
  });
}
