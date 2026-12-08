import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { DeliveryNotificationService } from './notification.service';

export class DeliveryNotificationController {
  constructor(
    private readonly notifService: DeliveryNotificationService = new DeliveryNotificationService()
  ) {}

  private getPartnerId(req: Request): string {
    return req.user!.partnerId || req.user!.userId;
  }

  getNotifications = async (req: Request, res: Response): Promise<void> => {
    const items = await this.notifService.getNotifications(this.getPartnerId(req));
    ApiResponse.success(
      res,
      items,
      'Rider notifications retrieved successfully',
      HttpStatus.OK
    );
  };

  markRead = async (req: Request, res: Response): Promise<void> => {
    const rawId = req.params.notificationId;
    const notificationId = Array.isArray(rawId) ? rawId[0] : rawId;
    const updated = await this.notifService.markRead(
      this.getPartnerId(req),
      notificationId
    );
    ApiResponse.success(res, updated, 'Notification marked as read', HttpStatus.OK);
  };

  markAllRead = async (req: Request, res: Response): Promise<void> => {
    const result = await this.notifService.markAllRead(this.getPartnerId(req));
    ApiResponse.success(
      res,
      result,
      'All notifications marked as read',
      HttpStatus.OK
    );
  };
}
