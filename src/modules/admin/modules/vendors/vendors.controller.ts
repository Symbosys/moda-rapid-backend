import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminVendorsService } from './vendors.service';

export class AdminVendorsController {
  constructor(private readonly service: AdminVendorsService = new AdminVendorsService()) {}

  listVendors = asyncHandler(async (req: Request, res: Response) => {
    const { search, page, limit } = req.query as unknown as {
      search?: string;
      page: number;
      limit: number;
    };
    const result = await this.service.listVendors({
      search,
      page: Number(page) || 1,
      limit: Number(limit) || 20,
    });
    return ApiResponse.success(res, result, 'Vendors fetched successfully');
  });

  getVendorById = asyncHandler(async (req: Request, res: Response) => {
    const vendor = await this.service.getVendorById(String(req.params.id));
    return ApiResponse.success(res, vendor, 'Vendor details fetched');
  });

  updateVendorStatus = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updateVendorStatus(
      String(req.params.id),
      req.body.status,
      req.body.reason
    );
    return ApiResponse.success(res, updated, 'Vendor status updated');
  });

  listVendorOwners = asyncHandler(async (req: Request, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const result = await this.service.listVendorOwners(search);
    return ApiResponse.success(res, result, 'Vendor owners fetched');
  });

  createVendorOwner = asyncHandler(async (req: Request, res: Response) => {
    const created = await this.service.createVendorOwner(req.body);
    return ApiResponse.success(
      res,
      created,
      'Vendor owner created',
      HttpStatus.CREATED
    );
  });

  updateVendorOwner = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updateVendorOwner(
      String(req.params.id),
      req.body
    );
    return ApiResponse.success(res, updated, 'Vendor owner updated');
  });
}
