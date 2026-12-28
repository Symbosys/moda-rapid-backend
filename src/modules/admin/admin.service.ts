import { AdminRole } from '@prisma/client';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../common/errors/app-error';
import { CryptoUtil } from '../../common/utils/crypto';
import { JwtUtil } from '../../common/utils/jwt';
import { AdminRepository } from './admin.repository';
import {
  AdminLoginInput,
  CreateAdminInput,
  UpdateAdminPermissionsInput,
  UpdateAdminStatusInput,
} from './admin.validator';

const DEFAULT_ADMIN_PERMISSIONS = [
  'dashboard',
  'users',
  'vendors',
  'delivery-partners',
  'orders',
  'payments',
  'products',
  'categories',
  'sub-categories',
  'reviews',
  'notifications',
  'settings',
  'admin-management',
  'logs',
  'support',
];

const DEFAULT_SUB_ADMIN_PERMISSIONS = ['dashboard', 'orders', 'vendors', 'support'];

export class AdminService {
  constructor(private readonly repo: AdminRepository = new AdminRepository()) {}

  async login(input: AdminLoginInput) {
    const admin = await this.repo.findByEmail(input.email);
    if (!admin) {
      throw new UnauthorizedError('Invalid email or password');
    }
    if (!admin.isActive) {
      throw new ForbiddenError('This admin account has been deactivated');
    }

    const isMatch = CryptoUtil.verifyPassword(input.password, admin.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedError('Invalid email or password');
    }

    await this.repo.updateLastLogin(admin.id);

    const payload = {
      userId: admin.id,
      adminId: admin.id,
      phoneNumber: admin.mobile || admin.email,
      role: admin.role,
      permissions: admin.permissions,
    };

    const accessToken = JwtUtil.generateAccessToken(payload);
    const refreshToken = JwtUtil.generateRefreshToken(payload);

    const { passwordHash: _ignored, ...safeAdmin } = admin;
    void _ignored;

    return {
      admin: safeAdmin,
      accessToken,
      refreshToken,
    };
  }

  async refreshToken(refreshToken: string) {
    const decoded = JwtUtil.verifyRefreshToken(refreshToken);
    const adminId = decoded.adminId || decoded.userId;
    const admin = await this.repo.findById(adminId);

    if (!admin || !admin.isActive) {
      throw new UnauthorizedError('Admin account not found or inactive');
    }

    const payload = {
      userId: admin.id,
      adminId: admin.id,
      phoneNumber: admin.mobile || admin.email,
      role: admin.role,
      permissions: admin.permissions,
    };

    return {
      accessToken: JwtUtil.generateAccessToken(payload),
      refreshToken: JwtUtil.generateRefreshToken(payload),
    };
  }

  async getMe(adminId: string) {
    const admin = await this.repo.findById(adminId);
    if (!admin) {
      throw new NotFoundError('Admin account not found');
    }
    return admin;
  }

  async listAdmins() {
    return this.repo.findAll();
  }

  async createAdmin(input: CreateAdminInput) {
    const existing = await this.repo.findByEmail(input.email);
    if (existing) {
      throw new ConflictError('An admin with this email already exists');
    }

    const role: AdminRole = input.role === 'ADMIN' ? 'ADMIN' : 'SUB_ADMIN';
    const permissions =
      input.permissions && input.permissions.length > 0
        ? input.permissions
        : role === 'ADMIN'
        ? DEFAULT_ADMIN_PERMISSIONS
        : DEFAULT_SUB_ADMIN_PERMISSIONS;

    const passwordHash = CryptoUtil.hashPassword(input.password);

    return this.repo.create({
      name: input.name,
      email: input.email,
      mobile: input.mobile,
      passwordHash,
      role,
      permissions,
    });
  }

  async updatePermissions(id: string, input: UpdateAdminPermissionsInput) {
    const target = await this.repo.findById(id);
    if (!target) {
      throw new NotFoundError('Admin account not found');
    }
    return this.repo.updatePermissions(id, input.permissions);
  }

  async updateStatus(id: string, requesterId: string, input: UpdateAdminStatusInput) {
    if (id === requesterId && !input.isActive) {
      throw new BadRequestError('You cannot deactivate your own account');
    }
    const target = await this.repo.findById(id);
    if (!target) {
      throw new NotFoundError('Admin account not found');
    }
    return this.repo.updateStatus(id, input.isActive);
  }

  async deleteAdmin(id: string, requesterId: string) {
    if (id === requesterId) {
      throw new BadRequestError('You cannot delete your own account');
    }
    const target = await this.repo.findById(id);
    if (!target) {
      throw new NotFoundError('Admin account not found');
    }
    if (target.role === 'ADMIN') {
      throw new ForbiddenError('Super Admin accounts cannot be deleted');
    }
    await this.repo.deleteById(id);
    return { deletedId: id };
  }
}
