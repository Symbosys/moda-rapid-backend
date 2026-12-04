import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from './app-error';
import { HttpStatus, ErrorCode } from '../constants/api-status';
import { logger } from '../utils/logger';

export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  next: NextFunction
): void => {
  // AppError (Custom Operational Errors)
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.errorCode,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  // Zod Validation Errors
  if (err instanceof ZodError) {
    const issues = err.issues || [];
    const formattedErrors = issues.map((e) => ({
      path: Array.isArray(e.path) ? e.path.join('.') : String(e.path),
      message: e.message,
    }));

    res.status(HttpStatus.BAD_REQUEST).json({
      success: false,
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Request validation failed',
        details: formattedErrors,
      },
    });
    return;
  }

  // Multer File Upload Errors
  if (err.name === 'MulterError') {
    const multerCode = (err as Error & { code?: string }).code;
    let message = err.message || 'Invalid file upload request';
    if (multerCode === 'LIMIT_FILE_SIZE') {
      message = 'Image size is too large. Maximum allowed size is 10MB per image.';
    } else if (multerCode === 'LIMIT_FILE_COUNT') {
      message = 'Too many images selected. Maximum 6 images can be uploaded at once.';
    }

    res.status(HttpStatus.BAD_REQUEST).json({
      success: false,
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message,
      },
    });
    return;
  }

  // Log unhandled unexpected errors
  logger.error('Unhandled System Error:', {
    message: err.message,
    stack: err.stack,
    url: req.originalUrl,
    method: req.method,
  });

  res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
    success: false,
    error: {
      code: ErrorCode.INTERNAL_ERROR,
      message:
        process.env.NODE_ENV === 'production'
          ? 'Internal server error occurred'
          : err.message,
    },
  });
};
