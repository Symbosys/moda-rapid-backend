import { Request, Response } from 'express';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminDashboardService } from './dashboard.service';

export class AdminDashboardController {
  constructor(private readonly service: AdminDashboardService = new AdminDashboardService()) {}

  getOverview = asyncHandler(async (_req: Request, res: Response) => {
    const overview = await this.service.getDashboardOverview();
    return ApiResponse.success(res, overview, 'Dashboard overview fetched');
  });
}
