import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminOffersService } from './offers.service';

export class AdminOffersController {
  constructor(private readonly service: AdminOffersService = new AdminOffersService()) {}

  listOffers = asyncHandler(async (_req: Request, res: Response) => {
    const offers = await this.service.listOffers();
    return ApiResponse.success(res, offers, 'Offers fetched');
  });

  createOffer = asyncHandler(async (req: Request, res: Response) => {
    const created = await this.service.createOffer(req.body);
    return ApiResponse.success(res, created, 'Offer created', HttpStatus.CREATED);
  });

  updateOffer = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updateOffer(String(req.params.id), req.body);
    return ApiResponse.success(res, updated, 'Offer updated');
  });

  deleteOffer = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.service.deleteOffer(String(req.params.id));
    return ApiResponse.success(res, result, 'Offer deleted');
  });
}
