import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminDeliveryService } from './delivery.service';

export class AdminDeliveryController {
  constructor(private readonly service: AdminDeliveryService = new AdminDeliveryService()) {}

  listPartners = asyncHandler(async (req: Request, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const deliveryPartners = await this.service.listPartners(search);
    return ApiResponse.success(res, { deliveryPartners }, 'Delivery partners fetched');
  });

  getPartnerById = asyncHandler(async (req: Request, res: Response) => {
    const partner = await this.service.getPartnerById(String(req.params.id));
    return ApiResponse.success(res, partner, 'Delivery partner fetched');
  });

  updatePartnerStatus = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updatePartnerStatus(
      String(req.params.id),
      req.body.status,
      req.body.reason
    );
    return ApiResponse.success(res, updated, 'Delivery partner status updated');
  });

  listGigs = asyncHandler(async (_req: Request, res: Response) => {
    const gigs = await this.service.listGigs();
    return ApiResponse.success(res, gigs, 'Delivery gigs fetched');
  });

  createGig = asyncHandler(async (req: Request, res: Response) => {
    const created = await this.service.createGig(req.body);
    return ApiResponse.success(res, created, 'Gig slots created', HttpStatus.CREATED);
  });

  updateGigSlot = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updateGigSlot(
      String(req.params.slotId),
      req.body
    );
    return ApiResponse.success(res, updated, 'Gig slot updated');
  });

  deleteGigSlot = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.service.deleteGigSlot(String(req.params.slotId));
    return ApiResponse.success(res, result, 'Gig slot deleted');
  });
}
