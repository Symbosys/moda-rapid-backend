import { DeliveryKycStatus } from '@prisma/client';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../common/errors/app-error';
import { ErrorCode } from '../../common/constants/api-status';
import { CryptoUtil } from '../../common/utils/crypto';
import { JwtUtil } from '../../common/utils/jwt';
import { logger } from '../../common/utils/logger';
import {
  DELIVERY_ROLE,
  mapEnumToVehicleLabel,
  mapVehicleTypeToEnum,
  normalizeDeliveryPhone,
} from './delivery.constants';
import {
  DeliveryOnboardingPersistenceInput,
  DeliveryPartnerWithDetails,
  DeliveryRepository,
} from './delivery.repository';
import {
  DeliveryKycSubmitInput,
  DeliveryOnboardingInput,
  RefreshDeliveryTokenInput,
  RequestDeliveryOtpInput,
  UpdateDeliveryProfileInput,
  VerifyDeliveryOtpInput,
} from './delivery.validator';

export interface RiderProfileDto {
  id: string;
  name: string;
  phone: string;
  rating: number;
  vehicleType: string;
  vehicleNumber: string;
  cityZone: string;
  avatar: string;
  isOnline: boolean;
  isAvailable: boolean;
  kycStatus: string;
  drivingLicenseNumber: string;
  rcNumber: string;
  idProofNumber: string;
  dlImagePath: string;
  dlBackImagePath: string;
  rcImagePath: string;
  idImagePath: string;
  email: string;
  accountHolderName: string;
  bankName: string;
  bankAccountNumber: string;
  ifscCode: string;
  upiId: string;
}

export class DeliveryService {
  constructor(private readonly deliveryRepo: DeliveryRepository = new DeliveryRepository()) {}

  private toRiderProfileDto(partner: DeliveryPartnerWithDetails): RiderProfileDto {
    const kyc = partner.kyc;
    const bank = partner.bankAccounts[0] ?? null;

    return {
      id: partner.id,
      name: partner.name,
      phone: partner.phone,
      rating: partner.rating,
      vehicleType: mapEnumToVehicleLabel(partner.vehicleType),
      vehicleNumber: partner.vehicleNumber,
      cityZone: partner.cityZone,
      avatar: partner.avatar,
      isOnline: partner.isOnline,
      isAvailable: partner.isAvailable,
      kycStatus: partner.kycStatus,
      drivingLicenseNumber: kyc?.drivingLicenseNumber ?? '',
      rcNumber: kyc?.rcNumber ?? '',
      idProofNumber: kyc?.idProofNumber ?? '',
      dlImagePath: kyc?.dlFrontUrl ?? '',
      dlBackImagePath: kyc?.dlBackUrl ?? '',
      rcImagePath: kyc?.rcImageUrl ?? '',
      idImagePath: kyc?.idImageUrl ?? '',
      email: partner.email ?? '',
      accountHolderName: bank?.accountHolderName ?? '',
      bankName: bank?.bankName ?? '',
      bankAccountNumber: bank?.accountNumber ?? '',
      ifscCode: bank?.ifscCode ?? '',
      upiId: bank?.upiId ?? '',
    };
  }

  private issueTokens(partner: DeliveryPartnerWithDetails) {
    const tokenPayload = {
      userId: partner.id,
      partnerId: partner.id,
      phoneNumber: partner.phone,
      role: DELIVERY_ROLE,
    };

    return {
      accessToken: JwtUtil.generateAccessToken(tokenPayload),
      refreshToken: JwtUtil.generateRefreshToken(tokenPayload),
      expiresIn: 86400,
    };
  }

  private toPersistenceInput(
    input: DeliveryOnboardingInput | DeliveryKycSubmitInput | UpdateDeliveryProfileInput
  ): DeliveryOnboardingPersistenceInput {
    const trimmedEmail = input.email?.trim();
    const vehicleType =
      input.vehicleType && input.vehicleType.trim().length > 0
        ? mapVehicleTypeToEnum(input.vehicleType)
        : undefined;

    return {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.email !== undefined
        ? { email: trimmedEmail && trimmedEmail.length > 0 ? trimmedEmail : null }
        : {}),
      ...(input.cityZone !== undefined ? { cityZone: input.cityZone.trim() } : {}),
      ...(input.avatar !== undefined ? { avatar: input.avatar.trim() } : {}),
      ...(vehicleType !== undefined ? { vehicleType } : {}),
      ...(input.vehicleNumber !== undefined
        ? { vehicleNumber: input.vehicleNumber.trim().toUpperCase() }
        : {}),
      ...(input.drivingLicenseNumber !== undefined
        ? { drivingLicenseNumber: input.drivingLicenseNumber.trim().toUpperCase() }
        : {}),
      ...(input.rcNumber !== undefined
        ? { rcNumber: input.rcNumber.trim().toUpperCase() }
        : {}),
      ...(input.idProofNumber !== undefined
        ? { idProofNumber: input.idProofNumber.trim().toUpperCase() }
        : {}),
      ...(input.dlImagePath !== undefined ? { dlFrontUrl: input.dlImagePath.trim() } : {}),
      ...(input.dlBackImagePath !== undefined
        ? { dlBackUrl: input.dlBackImagePath.trim() }
        : {}),
      ...(input.rcImagePath !== undefined ? { rcImageUrl: input.rcImagePath.trim() } : {}),
      ...(input.idImagePath !== undefined ? { idImageUrl: input.idImagePath.trim() } : {}),
      ...(input.accountHolderName !== undefined
        ? { accountHolderName: input.accountHolderName.trim() }
        : {}),
      ...(input.bankName !== undefined ? { bankName: input.bankName.trim() } : {}),
      ...(input.bankAccountNumber !== undefined
        ? { bankAccountNumber: input.bankAccountNumber.trim() }
        : {}),
      ...(input.ifscCode !== undefined
        ? { ifscCode: input.ifscCode.trim().toUpperCase() }
        : {}),
      ...(input.upiId !== undefined ? { upiId: input.upiId.trim() } : {}),
    };
  }

  async getSubsystemHealth(): Promise<{
    status: string;
    module: string;
    database: string;
    timestamp: string;
  }> {
    const dbHealthy = await this.deliveryRepo.pingDatabase();
    return {
      status: 'UP',
      module: 'ModaRappid Delivery Partner Subsystem',
      database: dbHealthy ? 'healthy' : 'unhealthy',
      timestamp: new Date().toISOString(),
    };
  }

  async requestOtp(input: RequestDeliveryOtpInput): Promise<{
    resendTimeoutSeconds: number;
    isNewRider: boolean;
    kycStatus: string | null;
    devOtp?: string;
  }> {
    const phone = normalizeDeliveryPhone(input.mobileNumber);
    const otp = CryptoUtil.generateNumericOtp(6);
    const otpHash = CryptoUtil.hashData(otp);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const existing = await this.deliveryRepo.findByPhone(phone);
    await this.deliveryRepo.createOtpSession(phone, otpHash, expiresAt, existing?.id);

    if (process.env.NODE_ENV !== 'production') {
      logger.info(`[DELIVERY DEV OTP] Mobile: ${phone} -> OTP: ${otp}`);
    }

    return {
      resendTimeoutSeconds: 30,
      isNewRider: !existing || existing.name.trim().length === 0,
      kycStatus: existing?.kycStatus ?? null,
      devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
    };
  }

  async verifyOtp(input: VerifyDeliveryOtpInput) {
    const phone = normalizeDeliveryPhone(input.mobileNumber);
    const otp = input.otp.trim();

    const session = await this.deliveryRepo.getActiveOtpSession(phone);
    let isMatch = false;

    if (session) {
      if (session.attempts >= 5) {
        throw new BadRequestError(
          'Too many failed OTP attempts. Please request a new OTP.'
        );
      }
      isMatch = CryptoUtil.verifyHash(otp, session.otpHash);
      if (!isMatch && process.env.NODE_ENV !== 'production' && otp === '123456') {
        isMatch = true;
      }
      if (!isMatch) {
        await this.deliveryRepo.incrementOtpAttempts(session.id);
        throw new BadRequestError('Incorrect OTP entered. Please try again.');
      }
    } else if (process.env.NODE_ENV !== 'production' && otp === '123456') {
      isMatch = true;
    } else {
      throw new BadRequestError('Invalid or expired OTP session. Please request a new OTP.');
    }

    let partner = await this.deliveryRepo.findByPhone(phone);
    let isNewRider = false;
    if (!partner) {
      partner = await this.deliveryRepo.createPartnerWithWallet(phone);
      isNewRider = true;
    }

    if (session) {
      await this.deliveryRepo.markOtpVerified(session.id, partner.id);
    }

    const tokens = this.issueTokens(partner);

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
      isNewRider,
      rider: this.toRiderProfileDto(partner),
    };
  }

  async refreshToken(input: RefreshDeliveryTokenInput) {
    const payload = JwtUtil.verifyRefreshToken(input.refreshToken);
    if (payload.role !== DELIVERY_ROLE) {
      throw new UnauthorizedError('Invalid delivery partner refresh token');
    }

    const partnerId = payload.partnerId || payload.userId;
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner account not found');
    }

    return this.issueTokens(partner);
  }

  async getProfile(partnerId: string): Promise<RiderProfileDto> {
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner profile not found');
    }
    return this.toRiderProfileDto(partner);
  }

  async updateProfile(
    partnerId: string,
    input: UpdateDeliveryProfileInput
  ): Promise<RiderProfileDto> {
    const existing = await this.deliveryRepo.findById(partnerId);
    if (!existing) {
      throw new NotFoundError('Delivery partner profile not found');
    }

    const updated = await this.deliveryRepo.upsertPartnerOnboardingAndDetails(
      partnerId,
      this.toPersistenceInput(input),
      { submitKyc: false }
    );
    return this.toRiderProfileDto(updated);
  }

  async saveOnboarding(
    partnerId: string,
    input: DeliveryOnboardingInput
  ): Promise<RiderProfileDto> {
    const existing = await this.deliveryRepo.findById(partnerId);
    if (!existing) {
      throw new NotFoundError('Delivery partner account not found');
    }

    const updated = await this.deliveryRepo.upsertPartnerOnboardingAndDetails(
      partnerId,
      this.toPersistenceInput(input),
      { submitKyc: false }
    );
    return this.toRiderProfileDto(updated);
  }

  async submitKyc(
    partnerId: string,
    input: DeliveryKycSubmitInput
  ): Promise<RiderProfileDto> {
    const existing = await this.deliveryRepo.findById(partnerId);
    if (!existing) {
      throw new NotFoundError('Delivery partner account not found');
    }

    const persisted = this.toPersistenceInput(input);
    const hasDl =
      Boolean(persisted.drivingLicenseNumber) ||
      Boolean(persisted.dlFrontUrl) ||
      Boolean(existing.kyc?.drivingLicenseNumber) ||
      Boolean(existing.kyc?.dlFrontUrl);

    if (!hasDl) {
      throw new BadRequestError(
        'Driving License number or document photo is required before KYC submission',
        ErrorCode.VALIDATION_ERROR
      );
    }

    const updated = await this.deliveryRepo.upsertPartnerOnboardingAndDetails(
      partnerId,
      persisted,
      { submitKyc: true }
    );
    return this.toRiderProfileDto(updated);
  }

  async getKycStatus(partnerId: string) {
    const partner = await this.deliveryRepo.findById(partnerId);
    if (!partner) {
      throw new NotFoundError('Delivery partner account not found');
    }
    return {
      kycStatus: partner.kycStatus,
      kyc: partner.kyc,
      rider: this.toRiderProfileDto(partner),
    };
  }

  async demoApproveKyc(partnerId: string): Promise<RiderProfileDto> {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenError('Demo KYC approval is disabled in production');
    }

    const existing = await this.deliveryRepo.findById(partnerId);
    if (!existing) {
      throw new NotFoundError('Delivery partner account not found');
    }

    const approved = await this.deliveryRepo.updateKycStatus(
      partnerId,
      DeliveryKycStatus.VERIFIED
    );
    return this.toRiderProfileDto(approved);
  }
}
