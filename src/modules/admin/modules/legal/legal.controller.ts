import { Request, Response } from 'express';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminLegalService } from './legal.service';

export class AdminLegalController {
  constructor(private readonly service: AdminLegalService = new AdminLegalService()) {}

  listDocuments = asyncHandler(async (_req: Request, res: Response) => {
    const docs = await this.service.listDocuments();
    return ApiResponse.success(res, docs, 'Legal documents fetched');
  });

  upsertDocument = asyncHandler(async (req: Request, res: Response) => {
    const saved = await this.service.upsertDocument(req.body);
    return ApiResponse.success(res, saved, 'Legal document saved');
  });
}
