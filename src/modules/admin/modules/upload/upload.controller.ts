import { Request, Response } from 'express';
import { StorageFactory } from '../../../../lib/storage';
import { AppError, BadRequestError } from '../../../../common/errors/app-error';
import { ErrorCode, HttpStatus } from '../../../../common/constants/api-status';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { logger } from '../../../../common/utils/logger';

export class AdminUploadController {
  private async uploadToStorage(file: Express.Multer.File, folder: string) {
    const configuredProvider = (process.env.STORAGE_PROVIDER || 'local').toLowerCase();
    try {
      const provider = StorageFactory.getProvider();
      return await provider.uploadFile(file, { folder: `modarappid/admin/${folder}` });
    } catch (err) {
      const message = (err as Error)?.message || 'Upload error';
      logger.error(`[AdminUpload] ${configuredProvider} failed: ${message}`);

      if (configuredProvider !== 'local') {
        const local = StorageFactory.create('local');
        return local.uploadFile(file, { folder: `admin/${folder}` });
      }

      throw new AppError(
        `Failed to upload image: ${message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
        ErrorCode.INTERNAL_ERROR
      );
    }
  }

  uploadMultiple = async (req: Request, res: Response): Promise<void> => {
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      throw new BadRequestError('At least one file is required (field: "files")');
    }

    const rawFolder = String(req.body?.folder || req.query?.folder || 'products');
    const folder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '') || 'products';

    const results = await Promise.all(files.map((f) => this.uploadToStorage(f, folder)));
    ApiResponse.success(
      res,
      results,
      `${results.length} file(s) uploaded`,
      HttpStatus.CREATED
    );
  };
}
