import { Request, Response } from 'express';
import { HttpStatus } from '../../common/constants/api-status';
import { UnauthorizedError } from '../../common/errors/app-error';
import { asyncHandler } from '../../common/utils/async-handler';
import { ApiResponse } from '../../common/utils/response-formatter';
import { AdminService } from './admin.service';

export class AdminController {
  constructor(private readonly service: AdminService = new AdminService()) {}

  login = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.service.login(req.body);
    return ApiResponse.success(res, result, 'Admin signed in successfully');
  });

  refreshToken = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.service.refreshToken(req.body.refreshToken);
    return ApiResponse.success(res, result, 'Token refreshed successfully');
  });

  logout = asyncHandler(async (req: Request, res: Response) => {
    return ApiResponse.success(res, null, 'Logged out successfully');
  });

  getMe = asyncHandler(async (req: Request, res: Response) => {
    const adminId = req.user?.adminId || req.user?.userId;
    if (!adminId) {
      throw new UnauthorizedError('Invalid admin token');
    }
    const admin = await this.service.getMe(adminId);
    return ApiResponse.success(res, admin, 'Admin profile fetched');
  });

  listAdmins = asyncHandler(async (_req: Request, res: Response) => {
    const admins = await this.service.listAdmins();
    return ApiResponse.success(res, admins, 'Admins fetched successfully');
  });

  createAdmin = asyncHandler(async (req: Request, res: Response) => {
    const created = await this.service.createAdmin(req.body);
    return ApiResponse.success(
      res,
      created,
      'Admin account created successfully',
      HttpStatus.CREATED
    );
  });

  updatePermissions = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updatePermissions(
      String(req.params.id),
      req.body
    );
    return ApiResponse.success(res, updated, 'Permissions updated successfully');
  });

  updateStatus = asyncHandler(async (req: Request, res: Response) => {
    const requesterId = req.user?.adminId || req.user?.userId || '';
    const updated = await this.service.updateStatus(
      String(req.params.id),
      requesterId,
      req.body
    );
    return ApiResponse.success(res, updated, 'Admin status updated successfully');
  });

  deleteAdmin = asyncHandler(async (req: Request, res: Response) => {
    const requesterId = req.user?.adminId || req.user?.userId || '';
    const result = await this.service.deleteAdmin(
      String(req.params.id),
      requesterId
    );
    return ApiResponse.success(res, result, 'Admin account deleted successfully');
  });
}
