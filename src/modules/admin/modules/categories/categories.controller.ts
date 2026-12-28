import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminCategoriesService } from './categories.service';

export class AdminCategoriesController {
  constructor(private readonly service: AdminCategoriesService = new AdminCategoriesService()) {}

  listCategories = asyncHandler(async (_req: Request, res: Response) => {
    const categories = await this.service.listCategories();
    return ApiResponse.success(res, categories, 'Categories fetched');
  });

  listSubCategories = asyncHandler(async (req: Request, res: Response) => {
    const categoryId =
      typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
    const subs = await this.service.listSubCategories(categoryId);
    return ApiResponse.success(res, subs, 'Sub-categories fetched');
  });

  createCategory = asyncHandler(async (req: Request, res: Response) => {
    const created = await this.service.createCategory(req.body);
    return ApiResponse.success(res, created, 'Category created', HttpStatus.CREATED);
  });

  updateCategory = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updateCategory(String(req.params.id), req.body);
    return ApiResponse.success(res, updated, 'Category updated');
  });
}
