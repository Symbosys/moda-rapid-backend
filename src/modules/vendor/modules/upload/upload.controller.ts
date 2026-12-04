import { Request, Response } from 'express';
import { StorageFactory } from '../../../../lib/storage';
import { BadRequestError } from '../../../../common/errors/app-error';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { HttpStatus } from '../../../../common/constants/api-status';
import { logger } from '../../../../common/utils/logger';

export class VendorUploadController {
  private async storeWithFallback(file: Express.Multer.File, folder: string) {
    try {
      const primary = StorageFactory.getProvider();
      return await primary.uploadFile(file, { folder: `modarappid/vendor/${folder}` });
    } catch (err) {
      logger.warn(`Primary storage failed, falling back to local storage: ${(err as Error)?.message}`);
      const local = StorageFactory.create('local');
      return local.uploadFile(file, { folder: `vendor/${folder}` });
    }
  }

  uploadSingle = async (req: Request, res: Response): Promise<void> => {
    const file = req.file;
    if (!file) {
      throw new BadRequestError('File is required (multipart form field: "file")');
    }

    const rawFolder = String(req.body?.folder || req.query?.folder || 'general');
    const folder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '') || 'general';
    const result = await this.storeWithFallback(file, folder);

    ApiResponse.success(res, result, 'File uploaded successfully', HttpStatus.CREATED);
  };

  uploadMultiple = async (req: Request, res: Response): Promise<void> => {
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      throw new BadRequestError('At least one file is required (multipart form field: "files")');
    }

    const rawFolder = String(req.body?.folder || req.query?.folder || 'general');
    const folder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '') || 'general';

    const results = await Promise.all(files.map((f) => this.storeWithFallback(f, folder)));
    ApiResponse.success(res, results, `${results.length} files uploaded successfully`, HttpStatus.CREATED);
  };
}
