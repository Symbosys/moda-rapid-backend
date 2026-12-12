import { VendorRepository, VendorAccount } from './vendor.repository';
import {
  RegisterVendorInput,
  UpdateVendorProfileInput,
  LoginVendorInput,
  RequestVendorOtpInput,
  VerifyVendorOtpInput,
  RefreshVendorTokenInput,
  VendorAnalyticsQueryInput,
} from './vendor.validator';
import { ConflictError, BadRequestError, NotFoundError } from '../../common/errors/app-error';
import { JwtUtil } from '../../common/utils/jwt';
import { CryptoUtil } from '../../common/utils/crypto';
import { logger } from '../../common/utils/logger';
import { VendorStoreService } from './modules/store/store.service';
import { VendorProductService } from './modules/products/product.service';
import { VendorOrderService } from './modules/orders/order.service';
import { VendorBankService } from './modules/bank/bank.service';
import { VendorKycService } from './modules/kyc/kyc.service';
import { VendorWalletService } from './modules/wallet/wallet.service';
import { VendorNotificationService } from './modules/notifications/notification.service';

export class VendorService {
  constructor(
    private readonly vendorRepo: VendorRepository = new VendorRepository(),
    private readonly storeService: VendorStoreService = new VendorStoreService(),
    private readonly productService: VendorProductService = new VendorProductService(),
    private readonly orderService: VendorOrderService = new VendorOrderService(),
    private readonly bankService: VendorBankService = new VendorBankService(),
    private readonly kycService: VendorKycService = new VendorKycService(),
    private readonly walletService: VendorWalletService = new VendorWalletService(),
    private readonly notificationService: VendorNotificationService = new VendorNotificationService()
  ) {}

  private issueTokens(vendor: VendorAccount) {
    const tokenPayload = {
      userId: vendor.id,
      phoneNumber: vendor.phone,
      role: 'VENDOR',
    };
    return {
      accessToken: JwtUtil.generateAccessToken(tokenPayload),
      refreshToken: JwtUtil.generateRefreshToken(tokenPayload),
      expiresIn: 86400,
    };
  }

  private async buildAuthState(vendor: VendorAccount) {
    const [store, bankData, kyc] = await Promise.all([
      vendor.storeId
        ? this.storeService.getStoreByVendorId(vendor.id, vendor.storeId)
        : Promise.resolve(null),
      this.bankService.getMyBanks(vendor.id),
      this.kycService.getKycStatus(vendor.id, vendor.storeId || undefined),
    ]);

    return {
      isNewVendor: vendor.onboardingStep === 'OTP_VERIFIED',
      needsRegistration: vendor.onboardingStep === 'OTP_VERIFIED',
      onboardingStep: vendor.onboardingStep,
      approvalStatus: vendor.approvalStatus,
      vendor,
      store,
      bankAccount: bankData.primaryBank,
      kyc,
      tokens: this.issueTokens(vendor),
    };
  }

  async requestOtp(input: RequestVendorOtpInput): Promise<{
    resendTimeoutSeconds: number;
    isNewVendor: boolean;
    onboardingStep: string | null;
    approvalStatus: string | null;
    devOtp?: string;
  }> {
    const formattedPhone = input.phone.trim().replace(/\s+/g, '');
    const otp = CryptoUtil.generateNumericOtp(6);
    const otpHash = CryptoUtil.hashData(otp);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await this.vendorRepo.createOtpSession(formattedPhone, otpHash, expiresAt);

    if (process.env.NODE_ENV !== 'production') {
      logger.info(`[VENDOR DEV OTP] Mobile: ${formattedPhone} -> OTP: ${otp}`);
    }

    const existingVendor = await this.vendorRepo.findByPhoneOrEmail(formattedPhone);

    return {
      resendTimeoutSeconds: 30,
      isNewVendor: !existingVendor || existingVendor.onboardingStep === 'OTP_VERIFIED',
      onboardingStep: existingVendor?.onboardingStep ?? null,
      approvalStatus: existingVendor?.approvalStatus ?? null,
      devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
    };
  }

  async verifyOtp(input: VerifyVendorOtpInput) {
    const formattedPhone = input.phone.trim().replace(/\s+/g, '');
    const inputOtp = input.otp.trim();

    const session = await this.vendorRepo.getOtpSession(formattedPhone);
    let isMatch = false;

    if (session) {
      if (session.attempts >= 5) {
        throw new BadRequestError('Too many failed OTP attempts. Please request a new OTP.');
      }
      isMatch = CryptoUtil.verifyHash(inputOtp, session.otpHash);
      if (!isMatch && process.env.NODE_ENV !== 'production' && inputOtp === '123456') {
        isMatch = true;
      }
      if (!isMatch) {
        await this.vendorRepo.incrementOtpAttempts(formattedPhone);
        throw new BadRequestError('Incorrect OTP entered. Please try again.');
      }
      await this.vendorRepo.clearOtpSession(formattedPhone);
    } else if (process.env.NODE_ENV !== 'production' && inputOtp === '123456') {
      isMatch = true;
    } else {
      throw new BadRequestError('Invalid or expired OTP session. Please request a new OTP.');
    }

    let vendor = await this.vendorRepo.findByPhoneOrEmail(formattedPhone);

    if (!vendor) {
      // Create minimal OTP-verified vendor shell so they proceed to Registration -> Bank -> Store -> KYC
      vendor = await this.vendorRepo.create({
        phone: formattedPhone,
        fullName: input.fullName?.trim() || null,
        businessName: input.businessName?.trim() || null,
        businessType: input.businessType || 'PROPRIETORSHIP',
        onboardingStep: 'OTP_VERIFIED',
        approvalStatus: 'PENDING_SUBMISSION',
      });
    }

    return this.buildAuthState(vendor);
  }

  async refreshToken(input: RefreshVendorTokenInput) {
    const payload = JwtUtil.verifyRefreshToken(input.refreshToken);
    const vendor = await this.vendorRepo.findById(payload.userId);
    if (!vendor) {
      throw new NotFoundError('Vendor account not found');
    }
    return {
      tokens: this.issueTokens(vendor),
      onboardingStep: vendor.onboardingStep,
      approvalStatus: vendor.approvalStatus,
    };
  }

  async register(input: RegisterVendorInput, authenticatedVendorId?: string) {
    const cleanPhone = input.phone.trim().replace(/\s+/g, '');

    let vendor: VendorAccount | null = authenticatedVendorId
      ? await this.vendorRepo.findById(authenticatedVendorId)
      : null;

    if (!vendor) {
      vendor = await this.vendorRepo.findByPhoneOrEmail(cleanPhone);
    }

    if (vendor && vendor.onboardingStep !== 'OTP_VERIFIED') {
      throw new ConflictError('Vendor account with this phone number already registered');
    }

    if (vendor) {
      vendor = (await this.vendorRepo.updateVendor(vendor.id, {
        fullName: input.fullName,
        email: input.email,
        alternatePhone: input.alternatePhone,
        businessName: input.businessName,
        businessType: input.businessType,
        logoUrl: input.logoUrl,
        shopPhotoUrls: input.shopPhotoUrls,
        onboardingStep: 'REGISTERED',
      }))!;
    } else {
      vendor = await this.vendorRepo.create({
        phone: cleanPhone,
        fullName: input.fullName,
        email: input.email,
        alternatePhone: input.alternatePhone,
        businessName: input.businessName,
        businessType: input.businessType,
        logoUrl: input.logoUrl,
        shopPhotoUrls: input.shopPhotoUrls,
        onboardingStep: 'REGISTERED',
        approvalStatus: 'PENDING_SUBMISSION',
      });
    }

    return this.buildAuthState(vendor);
  }

  async login(input: LoginVendorInput) {
    let vendor = await this.vendorRepo.findByPhoneOrEmail(input.phoneOrEmail);
    if (!vendor) {
      const isPhone = /^\+?[0-9]{10,15}$/.test(input.phoneOrEmail);
      vendor = await this.vendorRepo.create({
        phone: isPhone ? input.phoneOrEmail : '+919876543210',
        email: !isPhone ? input.phoneOrEmail : null,
        onboardingStep: 'OTP_VERIFIED',
        approvalStatus: 'PENDING_SUBMISSION',
      });
    }

    return this.buildAuthState(vendor);
  }

  async getProfile(vendorId: string) {
    const vendor = await this.vendorRepo.findById(vendorId);
    if (!vendor) {
      throw new NotFoundError('Vendor profile not found');
    }

    const [store, bankData, kyc] = await Promise.all([
      vendor.storeId
        ? this.storeService.getStoreByVendorId(vendorId, vendor.storeId)
        : Promise.resolve(null),
      this.bankService.getMyBanks(vendorId),
      this.kycService.getKycStatus(vendorId, vendor.storeId || undefined),
    ]);

    return {
      vendor,
      store,
      bankAccount: bankData.primaryBank,
      kyc,
    };
  }

  async updateProfile(vendorId: string, input: UpdateVendorProfileInput) {
    const updated = await this.vendorRepo.updateVendor(vendorId, input);
    if (!updated) {
      throw new NotFoundError('Vendor profile not found');
    }
    return this.getProfile(vendorId);
  }

  async getDashboard(vendorId: string, queryStoreId?: string) {
    const vendor = await this.vendorRepo.findById(vendorId);
    const storeId = queryStoreId || vendor?.storeId || undefined;
    const store = storeId ? await this.storeService.getStoreByVendorId(vendorId, storeId) : null;

    if (!storeId) {
      const wallet = await this.walletService.getWalletSummary(vendorId);
      const notifications = await this.notificationService.getNotifications(vendorId);
      return {
        vendor,
        store: null,
        overview: {
          todayRevenue: 0,
          totalSales: 0,
          totalOrders: 0,
          pendingOrders: 0,
          preparingOrders: 0,
          readyOrders: 0,
          outForDeliveryOrders: 0,
          activeProducts: 0,
          lowStockProducts: 0,
          walletBalance: wallet.availableBalance,
          unreadNotifications: notifications.unreadCount,
          rating: 0,
          isOpen: false,
        },
        recentOrders: [],
      };
    }

    const [products, orders, wallet, notifications] = await Promise.all([
      this.productService.getProducts(storeId),
      this.orderService.getStoreOrders(storeId),
      this.walletService.getWalletSummary(vendorId),
      this.notificationService.getNotifications(vendorId),
    ]);

    const todayKey = new Date().toISOString().slice(0, 10);
    const totalSales = orders
      .filter((o) => o.orderStatus !== 'CANCELLED')
      .reduce((acc, curr) => acc + (Number(curr.totalAmount) || 0), 0);

    const todayRevenue = orders
      .filter(
        (o) =>
          o.orderStatus !== 'CANCELLED' &&
          String(o.placedAt).slice(0, 10) === todayKey
      )
      .reduce((acc, curr) => acc + (Number(curr.totalAmount) || 0), 0);

    const countByStatus = (statuses: string[]) =>
      orders.filter((o) => statuses.includes(String(o.orderStatus))).length;

    const activeProducts = products.filter((p) => Boolean(p.isActive)).length;
    const lowStockProducts = products.filter((p) => {
      const variants = (p.variants as Array<{ stockQuantity?: number }> | undefined) || [];
      const totalStock = variants.reduce(
        (sum, v) => sum + (Number(v.stockQuantity) || 0),
        0
      );
      return totalStock > 0 && totalStock <= 5;
    }).length;

    const activeOrders = orders.filter(
      (o) => !['DELIVERED', 'CANCELLED'].includes(String(o.orderStatus))
    );

    return {
      vendor,
      store,
      overview: {
        todayRevenue,
        totalSales,
        totalOrders: orders.length,
        pendingOrders: countByStatus(['ORDER_PLACED', 'ORDER_ACCEPTED']),
        preparingOrders: countByStatus(['PREPARING_ORDER']),
        readyOrders: countByStatus(['READY_FOR_PICKUP', 'PARTNER_ASSIGNED']),
        outForDeliveryOrders: countByStatus(['PICKED_UP', 'OUT_FOR_DELIVERY']),
        activeProducts,
        lowStockProducts,
        walletBalance: wallet.availableBalance,
        unreadNotifications: notifications.unreadCount,
        rating: store?.rating || 4.8,
        isOpen: store?.isOpen ?? true,
        openingTime: store?.openingTime || '09:00 AM',
        closingTime: store?.closingTime || '10:00 PM',
      },
      recentOrders: activeOrders.slice(0, 20),
    };
  }

  async getAnalytics(vendorId: string, query: VendorAnalyticsQueryInput) {
    const vendor = await this.vendorRepo.findById(vendorId);
    const storeId = query.storeId || vendor?.storeId;
    const orders = storeId ? await this.orderService.getStoreOrders(storeId) : [];

    const now = new Date();
    let start: Date;
    let end: Date = now;

    if (query.period === 'today') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (query.period === '30d') {
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (query.period === 'custom' && query.startDate && query.endDate) {
      start = new Date(query.startDate);
      end = new Date(query.endDate);
    } else {
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    }

    const filtered = orders.filter((o) => {
      const placed = new Date(String(o.placedAt));
      return placed >= start && placed <= end;
    });

    const completed = filtered.filter((o) => o.orderStatus !== 'CANCELLED');
    const delivered = filtered.filter((o) => o.orderStatus === 'DELIVERED');
    const totalRevenue = completed.reduce(
      (sum, o) => sum + (Number(o.totalAmount) || 0),
      0
    );
    const avgOrderValue =
      completed.length > 0 ? Number((totalRevenue / completed.length).toFixed(2)) : 0;
    const completionRate =
      filtered.length > 0 ? Math.round((delivered.length / filtered.length) * 100) : 0;

    // Group by date for bar chart breakdown
    const dailyMap = new Map<string, { label: string; revenue: number; orders: number }>();
    for (const order of completed) {
      const dayKey = new Date(String(order.placedAt)).toISOString().slice(0, 10);
      const entry = dailyMap.get(dayKey) || { label: dayKey, revenue: 0, orders: 0 };
      entry.revenue += Number(order.totalAmount) || 0;
      entry.orders += 1;
      dailyMap.set(dayKey, entry);
    }

    // Aggregate top products sold
    const productStats = new Map<string, { productName: string; unitsSold: number; revenue: number }>();
    for (const order of completed) {
      const items = (order.items as Array<{ productName?: string; quantity?: number; totalPrice?: number }> | undefined) || [];
      for (const item of items) {
        const key = item.productName || 'Item';
        const existing = productStats.get(key) || { productName: key, unitsSold: 0, revenue: 0 };
        existing.unitsSold += Number(item.quantity) || 1;
        existing.revenue += Number(item.totalPrice) || 0;
        productStats.set(key, existing);
      }
    }

    const topSellingProducts = Array.from(productStats.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    return {
      period: query.period,
      range: { start: start.toISOString(), end: end.toISOString() },
      totalRevenue,
      totalOrders: filtered.length,
      completedOrders: delivered.length,
      cancelledOrders: filtered.length - completed.length,
      avgOrderValue,
      completionRate,
      dailyBreakdown: Array.from(dailyMap.values()),
      topSellingProducts,
    };
  }

  async saveFcmToken(vendorId: string, fcmToken: string): Promise<{ updated: boolean }> {
    const { prisma } = await import('../../config/database');
    await prisma.vendor.updateMany({
      where: { id: vendorId },
      data: { fcmToken },
    });
    return { updated: true };
  }
}
