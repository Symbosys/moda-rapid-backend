import { Request, Response } from 'express';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminPaymentsService } from './payments.service';

export class AdminPaymentsController {
  constructor(private readonly service: AdminPaymentsService = new AdminPaymentsService()) {}

  getDashboard = asyncHandler(async (_req: Request, res: Response) => {
    const data = await this.service.getPaymentsDashboard();
    return ApiResponse.success(res, data, 'Payments dashboard fetched');
  });
}
