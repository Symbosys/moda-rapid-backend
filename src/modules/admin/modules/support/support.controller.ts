import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminSupportService } from './support.service';

export class AdminSupportController {
  constructor(private readonly service: AdminSupportService = new AdminSupportService()) {}

  listSessions = asyncHandler(async (_req: Request, res: Response) => {
    const sessions = await this.service.listSessions();
    return ApiResponse.success(res, sessions, 'Support sessions fetched');
  });

  replyToSession = asyncHandler(async (req: Request, res: Response) => {
    const message = await this.service.replyToSession(
      String(req.params.id),
      req.body.text
    );
    return ApiResponse.success(res, message, 'Reply sent', HttpStatus.CREATED);
  });

  updateStatus = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updateStatus(
      String(req.params.id),
      req.body.status
    );
    return ApiResponse.success(res, updated, 'Support ticket updated');
  });
}
