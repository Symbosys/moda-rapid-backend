import { prisma } from '../../config/database';
import { User } from '@prisma/client';
import { UpdateUserProfileInput } from './user.validator';

export class UserRepository {
  async findById(userId: string): Promise<User | null> {
    return prisma.user.findUnique({
      where: { id: userId },
    });
  }

  async findByPhone(phoneNumber: string): Promise<User | null> {
    return prisma.user.findUnique({
      where: { phoneNumber },
    });
  }

  async updateProfile(userId: string, data: UpdateUserProfileInput, phoneNumber?: string): Promise<User> {
    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { id: userId },
          ...(phoneNumber ? [{ phoneNumber }] : []),
        ],
      },
    });

    if (existing) {
      return prisma.user.update({
        where: { id: existing.id },
        data: {
          ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
          ...(data.email !== undefined ? { email: data.email || null } : {}),
          ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl || null } : {}),
        },
      });
    }

    const phone = phoneNumber || '';
    return prisma.user.upsert({
      where: { phoneNumber: phone },
      update: {
        ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
        ...(data.email !== undefined ? { email: data.email || null } : {}),
        ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl || null } : {}),
      },
      create: {
        phoneNumber: phone,
        fullName: data.fullName || '',
        email: data.email || null,
        avatarUrl: data.avatarUrl || null,
      },
    });
  }

  async deleteAccountPermanently(
    userId: string,
    phoneNumber?: string,
  ): Promise<{
    deleted: boolean;
    deletedUserId: string;
    deletedPhone?: string;
    ordersDeleted: number;
    addressesDeleted: number;
  }> {
    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { id: userId },
          ...(phoneNumber ? [{ phoneNumber }] : []),
        ],
      },
      select: { id: true, phoneNumber: true },
    });

    if (!existing) {
      // Still clean up any stray OTP sessions tied to this phone number or ID
      await prisma.otpSession.deleteMany({
        where: {
          OR: [
            { userId },
            ...(phoneNumber ? [{ phoneNumber }] : []),
          ],
        },
      });
      return {
        deleted: true,
        deletedUserId: userId,
        deletedPhone: phoneNumber,
        ordersDeleted: 0,
        addressesDeleted: 0,
      };
    }

    const targetUserId = existing.id;
    const targetPhone = existing.phoneNumber;

    const counts = await prisma.$transaction(async (tx) => {
      // 1. Delete orders first (Order references User & Address without onDelete: Cascade;
      //    OrderItem, Payment, OrderAssignment, and OrderRejection cascade from Order).
      const ordersRes = await tx.order.deleteMany({
        where: { userId: targetUserId },
      });

      // 2. Delete user addresses
      const addressesRes = await tx.address.deleteMany({
        where: { userId: targetUserId },
      });

      // 3. Delete cart (CartItem cascades from Cart)
      await tx.cart.deleteMany({
        where: { userId: targetUserId },
      });

      // 4. Delete wishlist items
      await tx.wishlist.deleteMany({
        where: { userId: targetUserId },
      });

      // 5. Delete notifications
      await tx.notification.deleteMany({
        where: { userId: targetUserId },
      });

      // 6. Delete all OTP sessions by userId or phone number
      await tx.otpSession.deleteMany({
        where: {
          OR: [
            { userId: targetUserId },
            ...(targetPhone ? [{ phoneNumber: targetPhone }] : []),
          ],
        },
      });

      // 7. Finally delete the User record itself so future logins create a brand-new user
      await tx.user.delete({
        where: { id: targetUserId },
      });

      return {
        ordersDeleted: ordersRes.count,
        addressesDeleted: addressesRes.count,
      };
    });

    return {
      deleted: true,
      deletedUserId: targetUserId,
      deletedPhone: targetPhone,
      ordersDeleted: counts.ordersDeleted,
      addressesDeleted: counts.addressesDeleted,
    };
  }
}
