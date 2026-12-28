import { AdminRole } from '@prisma/client';
import { prisma } from '../../config/database';

export const ADMIN_PUBLIC_SELECT = {
  id: true,
  name: true,
  email: true,
  mobile: true,
  role: true,
  permissions: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export class AdminRepository {
  async findByEmail(email: string) {
    return prisma.admin.findUnique({
      where: { email: email.toLowerCase() },
    });
  }

  async findById(id: string) {
    return prisma.admin.findUnique({
      where: { id },
      select: ADMIN_PUBLIC_SELECT,
    });
  }

  async findAll() {
    return prisma.admin.findMany({
      select: ADMIN_PUBLIC_SELECT,
      orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async create(data: {
    name: string;
    email: string;
    mobile?: string;
    passwordHash: string;
    role: AdminRole;
    permissions: string[];
  }) {
    return prisma.admin.create({
      data: {
        ...data,
        email: data.email.toLowerCase(),
      },
      select: ADMIN_PUBLIC_SELECT,
    });
  }

  async updatePermissions(id: string, permissions: string[]) {
    return prisma.admin.update({
      where: { id },
      data: { permissions },
      select: ADMIN_PUBLIC_SELECT,
    });
  }

  async updateStatus(id: string, isActive: boolean) {
    return prisma.admin.update({
      where: { id },
      data: { isActive },
      select: ADMIN_PUBLIC_SELECT,
    });
  }

  async updateLastLogin(id: string) {
    return prisma.admin.update({
      where: { id },
      data: { lastLoginAt: new Date() },
    });
  }

  async deleteById(id: string) {
    return prisma.admin.delete({
      where: { id },
    });
  }
}
