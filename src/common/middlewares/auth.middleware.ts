import { Request, Response, NextFunction } from 'express';
import { JwtUtil, TokenPayload } from '../utils/jwt';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

export const authenticate = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedError('Authorization token required (Bearer token format)');
  }

  const token = authHeader.split(' ')[1];

  if (!token) {
    throw new UnauthorizedError('Token is missing');
  }

  const payload = JwtUtil.verifyAccessToken(token);
  req.user = payload;
  next();
};

export const requireDeliveryPartner = (req: Request, res: Response, next: NextFunction): void => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required');
  }
  if (req.user.role !== 'DELIVERY_PARTNER') {
    throw new ForbiddenError('Delivery Partner role required to access this endpoint');
  }
  next();
};

export const requireAdmin = (req: Request, res: Response, next: NextFunction): void => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required');
  }
  if (req.user.role !== 'ADMIN' && req.user.role !== 'SUB_ADMIN') {
    throw new ForbiddenError('Admin access required');
  }
  next();
};

export const requireSuperAdmin = (req: Request, res: Response, next: NextFunction): void => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required');
  }
  if (req.user.role !== 'ADMIN') {
    throw new ForbiddenError('Super Admin role required');
  }
  next();
};

export const requireAdminPermission = (permission: string) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }
    if (req.user.role === 'ADMIN') {
      next();
      return;
    }
    if (req.user.role === 'SUB_ADMIN' && req.user.permissions?.includes(permission)) {
      next();
      return;
    }
    throw new ForbiddenError(`Missing required permission: ${permission}`);
  };
};

export const optionalAuthenticate = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    if (token) {
      try {
        const payload = JwtUtil.verifyAccessToken(token);
        req.user = payload;
      } catch {
        // Silently ignore if token is invalid for optional auth
      }
    }
  }

  next();
};
