import { Request, Response } from 'express';
import { HttpStatus } from '../../common/constants/api-status';
import { ApiResponse } from '../../common/utils/response-formatter';
import { DeliveryService } from './delivery.service';

export class DeliveryController {
  constructor(private readonly deliveryService: DeliveryService = new DeliveryService()) {}

  private getPartnerId(req: Request): string {
    return req.user!.partnerId || req.user!.userId;
  }

  getHealth = async (req: Request, res: Response): Promise<void> => {
    const health = await this.deliveryService.getSubsystemHealth();
    ApiResponse.success(
      res,
      health,
      'Delivery Partner module is healthy',
      HttpStatus.OK
    );
  };

  requestOtp = async (req: Request, res: Response): Promise<void> => {
    const result = await this.deliveryService.requestOtp(req.body);
    ApiResponse.success(
      res,
      result,
      'OTP sent successfully to rider mobile number',
      HttpStatus.OK
    );
  };

  verifyOtp = async (req: Request, res: Response): Promise<void> => {
    const result = await this.deliveryService.verifyOtp(req.body);
    ApiResponse.success(
      res,
      result,
      'Delivery partner logged in successfully',
      HttpStatus.OK
    );
  };

  refreshToken = async (req: Request, res: Response): Promise<void> => {
    const tokens = await this.deliveryService.refreshToken(req.body);
    ApiResponse.success(
      res,
      tokens,
      'Session refreshed successfully',
      HttpStatus.OK
    );
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    ApiResponse.success(
      res,
      { loggedOut: true },
      'Logged out successfully',
      HttpStatus.OK
    );
  };

  getProfile = async (req: Request, res: Response): Promise<void> => {
    const profile = await this.deliveryService.getProfile(this.getPartnerId(req));
    ApiResponse.success(
      res,
      profile,
      'Rider profile retrieved successfully',
      HttpStatus.OK
    );
  };

  updateProfile = async (req: Request, res: Response): Promise<void> => {
    const profile = await this.deliveryService.updateProfile(
      this.getPartnerId(req),
      req.body
    );
    ApiResponse.success(
      res,
      profile,
      'Rider profile updated successfully',
      HttpStatus.OK
    );
  };

  saveOnboarding = async (req: Request, res: Response): Promise<void> => {
    const profile = await this.deliveryService.saveOnboarding(
      this.getPartnerId(req),
      req.body
    );
    ApiResponse.success(
      res,
      profile,
      'Rider onboarding details saved successfully',
      HttpStatus.OK
    );
  };

  submitKyc = async (req: Request, res: Response): Promise<void> => {
    const profile = await this.deliveryService.submitKyc(
      this.getPartnerId(req),
      req.body
    );
    ApiResponse.success(
      res,
      profile,
      'KYC documents submitted for verification',
      HttpStatus.OK
    );
  };

  getKycStatus = async (req: Request, res: Response): Promise<void> => {
    const result = await this.deliveryService.getKycStatus(this.getPartnerId(req));
    ApiResponse.success(
      res,
      result,
      'KYC verification status retrieved successfully',
      HttpStatus.OK
    );
  };

  demoApproveKyc = async (req: Request, res: Response): Promise<void> => {
    const profile = await this.deliveryService.demoApproveKyc(this.getPartnerId(req));
    ApiResponse.success(
      res,
      profile,
      'Demo KYC approved successfully',
      HttpStatus.OK
    );
  };

  toggleDutyStatus = async (req: Request, res: Response): Promise<void> => {
    const result = await this.deliveryService.toggleDutyStatus(
      this.getPartnerId(req),
      req.body
    );
    ApiResponse.success(
      res,
      result,
      result.isOnline
        ? 'Rider is now Online and ready for orders'
        : 'Rider is now Offline',
      HttpStatus.OK
    );
  };

  updateLocation = async (req: Request, res: Response): Promise<void> => {
    const result = await this.deliveryService.updateLocation(
      this.getPartnerId(req),
      req.body
    );
    ApiResponse.success(
      res,
      result,
      'Rider location updated successfully',
      HttpStatus.OK
    );
  };

  getDashboard = async (req: Request, res: Response): Promise<void> => {
    const dashboard = await this.deliveryService.getDashboard(this.getPartnerId(req));
    ApiResponse.success(
      res,
      dashboard,
      'Rider dashboard feed retrieved successfully',
      HttpStatus.OK
    );
  };

  saveFcmToken = async (req: Request, res: Response): Promise<void> => {
    const result = await this.deliveryService.saveFcmToken(
      this.getPartnerId(req),
      req.body.fcmToken
    );
    ApiResponse.success(
      res,
      result,
      'Rider FCM token saved successfully',
      HttpStatus.OK
    );
  };
}
