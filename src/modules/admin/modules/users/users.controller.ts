import { Request, Response } from 'express';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { AdminUsersService } from './users.service';

export class AdminUsersController {
  constructor(private readonly service: AdminUsersService = new AdminUsersService()) {}

  listUsers = asyncHandler(async (req: Request, res: Response) => {
    const { search, page, limit } = req.query as unknown as {
      search?: string;
      page: number;
      limit: number;
    };
    const result = await this.service.listUsers({
      search,
      page: Number(page) || 1,
      limit: Number(limit) || 20,
    });
    return ApiResponse.success(res, result, 'Users fetched successfully');
  });

  getUserById = asyncHandler(async (req: Request, res: Response) => {
    const user = await this.service.getUserById(String(req.params.id));
    return ApiResponse.success(res, user, 'User details fetched');
  });

  updateUserStatus = asyncHandler(async (req: Request, res: Response) => {
    const updated = await this.service.updateUserStatus(
      String(req.params.id),
      Boolean(req.body.isActive)
    );
    return ApiResponse.success(res, updated, 'User status updated');
  });

  deleteUser = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.service.deleteUser(String(req.params.id));
    return ApiResponse.success(res, result, 'User deleted successfully');
  });
}
