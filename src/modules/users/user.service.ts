import fs from 'fs';
import path from 'path';
import { UserRepository } from './user.repository';
import { NotFoundError } from '../../common/errors/app-error';
import { UpdateUserProfileInput } from './user.validator';
import { logger } from '../../common/utils/logger';
import { AddressService } from '../addresses/address.service';
import { CartService } from '../cart/cart.service';
import { OrderService } from '../orders/order.service';

export class UserService {
  public static readonly memoryProfiles = new Map<string, any>();
  private static readonly dataDir = path.resolve(process.cwd(), 'data');
  private static readonly dbFile = path.resolve(process.cwd(), 'data', 'user_profiles.json');

  constructor(private readonly userRepo: UserRepository = new UserRepository()) {
    UserService.loadFromFile();
  }

  private static loadFromFile() {
    try {
      if (!fs.existsSync(UserService.dataDir)) {
        fs.mkdirSync(UserService.dataDir, { recursive: true });
      }
      if (fs.existsSync(UserService.dbFile)) {
        const raw = fs.readFileSync(UserService.dbFile, 'utf-8');
        const list = JSON.parse(raw);
        if (typeof list === 'object' && list !== null) {
          for (const [key, val] of Object.entries(list)) {
            UserService.memoryProfiles.set(key, val);
          }
        }
      }
    } catch {
      // Ignore initial file read error
    }
  }

  private static saveToFile() {
    try {
      if (!fs.existsSync(UserService.dataDir)) {
        fs.mkdirSync(UserService.dataDir, { recursive: true });
      }
      const obj: Record<string, any> = {};
      for (const [key, val] of UserService.memoryProfiles.entries()) {
        obj[key] = val;
      }
      fs.writeFileSync(UserService.dbFile, JSON.stringify(obj, null, 2), 'utf-8');
    } catch (e) {
      logger.error('Failed to write user profiles to persistent disk storage', e);
    }
  }

  static getStaticProfile(key: string) {
    UserService.loadFromFile();
    return UserService.memoryProfiles.get(key);
  }

  async getProfile(userId: string, phoneNumber?: string) {
    UserService.loadFromFile();
    let user: any = null;
    try {
      user = await this.userRepo.findById(userId);
      if (!user && phoneNumber) {
        user = await this.userRepo.findByPhone(phoneNumber);
      }
    } catch (e) {
      logger.warn(`PostgreSQL getProfile fallback for user ${userId}: ${(e as any)?.message || e}`);
      user = null;
    }

    const cached = UserService.memoryProfiles.get(userId) ||
      (phoneNumber ? UserService.memoryProfiles.get(phoneNumber) : null);

    if (!user) {
      user = cached || {
        id: userId,
        phoneNumber: phoneNumber || '',
        fullName: '',
        email: '',
        avatarUrl: '',
        role: 'CUSTOMER',
        isActive: true,
        createdAt: new Date(),
      };
    } else if (cached?.avatarUrl && !user.avatarUrl) {
      user.avatarUrl = cached.avatarUrl;
    }

    return {
      id: user.id,
      phoneNumber: user.phoneNumber,
      fullName: user.fullName || '',
      email: user.email || '',
      avatarUrl: user.avatarUrl || '',
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
    };
  }

  async updateProfile(userId: string, input: UpdateUserProfileInput, phoneNumber?: string) {
    UserService.loadFromFile();
    let updated: any = null;
    try {
      updated = await this.userRepo.updateProfile(userId, input, phoneNumber);
      logger.info(`Profile updated in PostgreSQL database for user ${userId}`);
    } catch (e) {
      logger.warn(`Prisma DB updateProfile fallback for ${userId}: ${(e as any)?.message || e}`);
      const existing = UserService.memoryProfiles.get(userId) ||
        (phoneNumber ? UserService.memoryProfiles.get(phoneNumber) : null) || {};

      updated = {
        id: userId,
        phoneNumber: phoneNumber || existing.phoneNumber || '',
        fullName: input.fullName !== undefined ? input.fullName : (existing.fullName || ''),
        email: input.email !== undefined ? input.email : (existing.email || ''),
        avatarUrl: input.avatarUrl !== undefined ? input.avatarUrl : (existing.avatarUrl || ''),
        role: existing.role || 'CUSTOMER',
        updatedAt: new Date(),
      };
    }

    if (updated) {
      UserService.memoryProfiles.set(userId, updated);
      if (updated.phoneNumber) {
        UserService.memoryProfiles.set(updated.phoneNumber, updated);
      }
      UserService.saveToFile();
    }

    return {
      id: updated.id,
      phoneNumber: updated.phoneNumber,
      fullName: updated.fullName || '',
      email: updated.email || '',
      avatarUrl: updated.avatarUrl || '',
      role: updated.role,
      updatedAt: updated.updatedAt,
    };
  }

  async saveFcmToken(userId: string, fcmToken: string): Promise<{ updated: boolean }> {
    try {
      const { prisma } = await import('../../config/database');
      await prisma.user.updateMany({
        where: { id: userId },
        data: { fcmToken },
      });
    } catch (e) {
      logger.warn(`Failed saving customer FCM token for ${userId}: ${(e as Error)?.message}`);
    }
    return { updated: true };
  }

  async deleteAccount(userId: string, phoneNumber?: string) {
    UserService.loadFromFile();

    let resolvedUserId = userId;
    let resolvedPhone = phoneNumber;
    let ordersDeleted = 0;
    let addressesDeleted = 0;

    try {
      const dbResult = await this.userRepo.deleteAccountPermanently(userId, phoneNumber);
      resolvedUserId = dbResult.deletedUserId;
      resolvedPhone = dbResult.deletedPhone || phoneNumber;
      ordersDeleted = dbResult.ordersDeleted;
      addressesDeleted = dbResult.addressesDeleted;
      logger.info(
        `Account permanently deleted from PostgreSQL for user ${resolvedUserId} (orders: ${ordersDeleted}, addresses: ${addressesDeleted})`,
      );
    } catch (e) {
      logger.warn(`PostgreSQL deleteAccount fallback for ${userId}: ${(e as any)?.message || e}`);
      throw e;
    } finally {
      // Always wipe profile disk/memory cache & fallback stores for this user
      const keysToClear = [userId, resolvedUserId, phoneNumber, resolvedPhone]
        .filter((k): k is string => Boolean(k && k.trim().length > 0));

      let profileChanged = false;
      for (const key of keysToClear) {
        if (UserService.memoryProfiles.delete(key)) {
          profileChanged = true;
        }
      }

      const defaultProfile = UserService.memoryProfiles.get('default');
      if (
        defaultProfile &&
        (keysToClear.includes(defaultProfile.id) ||
          (defaultProfile.phoneNumber && keysToClear.includes(defaultProfile.phoneNumber)))
      ) {
        UserService.memoryProfiles.delete('default');
        profileChanged = true;
      }

      if (profileChanged) {
        UserService.saveToFile();
      }

      AddressService.clearUserCache(keysToClear);
      CartService.clearUserCache(keysToClear);
      OrderService.clearUserCache(keysToClear);
    }

    return {
      deleted: true,
      userId: resolvedUserId,
      ordersDeleted,
      addressesDeleted,
    };
  }
}
