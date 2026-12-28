import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminProductsService } from './products.service';

export class AdminProductsController {
  constructor(private readonly service: AdminProductsService = new AdminProductsService()) {}

  listProducts = asyncHandler(async (req: Request, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const products = await this.service.listProducts(search);
    return ApiResponse.success(res, { products }, 'Products fetched');
  });

  createProduct = asyncHandler(async (req: Request, res: Response) => {
    const created = await this.service.createProduct(req.body);
    return ApiResponse.success(res, created, 'Product created', HttpStatus.CREATED);
  });

  updateProduct = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updateProduct(String(req.params.id), req.body);
    return ApiResponse.success(res, updated, 'Product updated');
  });
}
