import { Request, Response } from 'express';
import { StorageFactory } from '../../../../lib/storage';
import { AppError, BadRequestError } from '../../../../common/errors/app-error';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { ErrorCode, HttpStatus } from '../../../../common/constants/api-status';
import { logger } from '../../../../common/utils/logger';

export class VendorUploadController {
  private async uploadToCloudStorage(file: Express.Multer.File, folder: string) {
    const configuredProvider = (process.env.STORAGE_PROVIDER || 'cloudinary').toLowerCase();
    try {
      const primary = StorageFactory.getProvider();
      return await primary.uploadFile(file, { folder: `modarappid/vendor/${folder}` });
    } catch (err) {
      const message = (err as Error)?.message || 'Unknown upload error';
      logger.error(`[VendorUpload] ${configuredProvider} upload failed: ${message}`);

      if (configuredProvider === 'local') {
        const local = StorageFactory.create('local');
        return local.uploadFile(file, { folder: `vendor/${folder}` });
      }

      throw new AppError(
        `Failed to upload image to ${configuredProvider}: ${message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
        ErrorCode.INTERNAL_ERROR
      );
    }
  }

  uploadSingle = async (req: Request, res: Response): Promise<void> => {
    const file = req.file;
    if (!file) {
      throw new BadRequestError('File is required (multipart form field: "file")');
    }

    const rawFolder = String(req.body?.folder || req.query?.folder || 'general');
    const folder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '') || 'general';
    const result = await this.uploadToCloudStorage(file, folder);

    ApiResponse.success(res, result, 'File uploaded successfully', HttpStatus.CREATED);
  };

  uploadMultiple = async (req: Request, res: Response): Promise<void> => {
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      throw new BadRequestError('At least one file is required (multipart form field: "files")');
    }

    const rawFolder = String(req.body?.folder || req.query?.folder || 'general');
    const folder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '') || 'general';

    const results = await Promise.all(files.map((f) => this.uploadToCloudStorage(f, folder)));
    ApiResponse.success(res, results, `${results.length} files uploaded successfully`, HttpStatus.CREATED);
  };
}
