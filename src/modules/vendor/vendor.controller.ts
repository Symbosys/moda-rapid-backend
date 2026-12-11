import { Request, Response } from 'express';
import { VendorService } from './vendor.service';
import { ApiResponse } from '../../common/utils/response-formatter';
import { HttpStatus } from '../../common/constants/api-status';
import { VendorAnalyticsQueryInput } from './vendor.validator';

export class VendorController {
  constructor(private readonly vendorService: VendorService = new VendorService()) {}

  requestOtp = async (req: Request, res: Response): Promise<void> => {
    const result = await this.vendorService.requestOtp(req.body);
    ApiResponse.success(res, result, 'OTP sent successfully to vendor mobile number', HttpStatus.OK);
  };

  verifyOtp = async (req: Request, res: Response): Promise<void> => {
    const result = await this.vendorService.verifyOtp(req.body);
    ApiResponse.success(res, result, 'Vendor logged in successfully with OTP', HttpStatus.OK);
  };

  refreshToken = async (req: Request, res: Response): Promise<void> => {
    const result = await this.vendorService.refreshToken(req.body);
    ApiResponse.success(res, result, 'Vendor session refreshed successfully', HttpStatus.OK);
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    ApiResponse.success(res, { loggedOut: true }, 'Vendor logged out successfully', HttpStatus.OK);
  };

  register = async (req: Request, res: Response): Promise<void> => {
    const result = await this.vendorService.register(req.body, req.user?.userId);
    ApiResponse.success(res, result, 'Vendor registration details saved successfully', HttpStatus.CREATED);
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const result = await this.vendorService.login(req.body);
    ApiResponse.success(res, result, 'Vendor logged in successfully', HttpStatus.OK);
  };

  getProfile = async (req: Request, res: Response): Promise<void> => {
    const profile = await this.vendorService.getProfile(req.user!.userId);
    ApiResponse.success(res, profile, 'Vendor profile retrieved successfully', HttpStatus.OK);
  };

  updateProfile = async (req: Request, res: Response): Promise<void> => {
    const profile = await this.vendorService.updateProfile(req.user!.userId, req.body);
    ApiResponse.success(res, profile, 'Vendor profile updated successfully', HttpStatus.OK);
  };

  getDashboard = async (req: Request, res: Response): Promise<void> => {
    const storeId = req.query.storeId as string | undefined;
    const dashboard = await this.vendorService.getDashboard(req.user!.userId, storeId);
    ApiResponse.success(res, dashboard, 'Vendor dashboard statistics retrieved successfully', HttpStatus.OK);
  };

  getAnalytics = async (req: Request, res: Response): Promise<void> => {
    const analytics = await this.vendorService.getAnalytics(
      req.user!.userId,
      req.query as unknown as VendorAnalyticsQueryInput
    );
    ApiResponse.success(res, analytics, 'Vendor sales analytics retrieved successfully', HttpStatus.OK);
  };

  saveFcmToken = async (req: Request, res: Response): Promise<void> => {
    const result = await this.vendorService.saveFcmToken(req.user!.userId, req.body.fcmToken);
    ApiResponse.success(res, result, 'Vendor FCM token saved successfully', HttpStatus.OK);
  };
}
