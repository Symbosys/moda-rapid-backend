import { Request, Response } from 'express';
import { VendorNotificationService } from './notification.service';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { HttpStatus } from '../../../../common/constants/api-status';

export class VendorNotificationController {
  constructor(
    private readonly notificationService: VendorNotificationService = new VendorNotificationService()
  ) {}

  getNotifications = async (req: Request, res: Response): Promise<void> => {
    const type = req.query.type as string | undefined;
    const data = await this.notificationService.getNotifications(req.user!.userId, type);
    ApiResponse.success(res, data, 'Vendor notifications fetched successfully', HttpStatus.OK);
  };

  markAsRead = async (req: Request, res: Response): Promise<void> => {
    const result = await this.notificationService.markAsRead(req.user!.userId, req.params.id);
    ApiResponse.success(res, result, 'Notification marked as read', HttpStatus.OK);
  };

  markAllRead = async (req: Request, res: Response): Promise<void> => {
    const result = await this.notificationService.markAllRead(req.user!.userId);
    ApiResponse.success(res, result, 'All notifications marked as read', HttpStatus.OK);
  };
}
