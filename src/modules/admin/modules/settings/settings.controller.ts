import { Request, Response } from 'express';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminSettingsService } from './settings.service';

export class AdminSettingsController {
  constructor(private readonly service: AdminSettingsService = new AdminSettingsService()) {}

  listSettings = asyncHandler(async (_req: Request, res: Response) => {
    const result = await this.service.listSettings();
    return ApiResponse.success(res, result, 'Settings fetched');
  });

  upsertSetting = asyncHandler(async (req: Request, res: Response) => {
    const saved = await this.service.upsertSetting(req.body.key, req.body.value);
    return ApiResponse.success(res, saved, 'Setting saved');
  });
}
