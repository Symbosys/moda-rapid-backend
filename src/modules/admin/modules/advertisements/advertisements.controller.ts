import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminAdvertisementsService } from './advertisements.service';

export class AdminAdvertisementsController {
  constructor(
    private readonly service: AdminAdvertisementsService = new AdminAdvertisementsService()
  ) {}

  listAds = asyncHandler(async (_req: Request, res: Response) => {
    const ads = await this.service.listAds();
    return ApiResponse.success(res, ads, 'Advertisements fetched');
  });

  createAd = asyncHandler(async (req: Request, res: Response) => {
    const created = await this.service.createAd(req.body);
    return ApiResponse.success(res, created, 'Advertisement created', HttpStatus.CREATED);
  });

  updateAd = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updateAd(String(req.params.id), req.body);
    return ApiResponse.success(res, updated, 'Advertisement updated');
  });

  deleteAd = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.service.deleteAd(String(req.params.id));
    return ApiResponse.success(res, result, 'Advertisement deleted');
  });
}
