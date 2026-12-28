import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminSubscriptionsService } from './subscriptions.service';

export class AdminSubscriptionsController {
  constructor(
    private readonly service: AdminSubscriptionsService = new AdminSubscriptionsService()
  ) {}

  listPlans = asyncHandler(async (_req: Request, res: Response) => {
    const plans = await this.service.listPlans();
    return ApiResponse.success(res, plans, 'Subscription plans fetched');
  });

  createPlan = asyncHandler(async (req: Request, res: Response) => {
    const created = await this.service.createPlan(req.body);
    return ApiResponse.success(res, created, 'Subscription plan created', HttpStatus.CREATED);
  });

  updatePlan = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updatePlan(String(req.params.id), req.body);
    return ApiResponse.success(res, updated, 'Subscription plan updated');
  });

  deletePlan = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.service.deletePlan(String(req.params.id));
    return ApiResponse.success(res, result, 'Subscription plan deleted');
  });

  listVendorSubscriptions = asyncHandler(async (_req: Request, res: Response) => {
    const subs = await this.service.listVendorSubscriptions();
    return ApiResponse.success(res, subs, 'Vendor subscriptions fetched');
  });
}
