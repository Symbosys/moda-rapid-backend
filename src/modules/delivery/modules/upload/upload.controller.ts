import { Request, Response } from 'express';
import { StorageFactory } from '../../../../lib/storage';
import { AppError, BadRequestError } from '../../../../common/errors/app-error';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { ErrorCode, HttpStatus } from '../../../../common/constants/api-status';
import { logger } from '../../../../common/utils/logger';
import { DeliveryRepository } from '../../delivery.repository';

export class DeliveryUploadController {
  constructor(
    private readonly deliveryRepo: DeliveryRepository = new DeliveryRepository()
  ) {}

  private async uploadToStorage(file: Express.Multer.File, folder: string) {
    const configuredProvider = (process.env.STORAGE_PROVIDER || 'cloudinary').toLowerCase();
    try {
      const primary = StorageFactory.getProvider();
      return await primary.uploadFile(file, { folder: `modarappid/delivery/${folder}` });
    } catch (err) {
      const message = (err as Error)?.message || 'Unknown upload error';
      logger.error(`[DeliveryUpload] ${configuredProvider} upload failed: ${message}`);

      if (configuredProvider === 'local') {
        const local = StorageFactory.create('local');
        return local.uploadFile(file, { folder: `delivery/${folder}` });
      }

      throw new AppError(
        `Failed to upload file to ${configuredProvider}: ${message}`,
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

    const rawFolder = String(req.body?.folder || req.query?.folder || 'kyc');
    const folder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '') || 'kyc';
    const rawField = req.body?.field ? String(req.body.field) : undefined;
    const rawOrderId = req.body?.orderId ? String(req.body.orderId) : undefined;

    const result = await this.uploadToStorage(file, folder);

    const partnerId = req.user?.partnerId || req.user?.userId;
    const persistedField = partnerId
      ? await this.deliveryRepo.persistUploadedAssetUrl({
          partnerId,
          url: result.url,
          folder,
          field: rawField,
          orderId: rawOrderId,
        })
      : null;

    ApiResponse.success(
      res,
      {
        ...result,
        persistedField,
        savedToDatabase: Boolean(persistedField),
      },
      'File uploaded successfully',
      HttpStatus.CREATED
    );
  };

  uploadMultiple = async (req: Request, res: Response): Promise<void> => {
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      throw new BadRequestError('At least one file is required (multipart form field: "files")');
    }

    const rawFolder = String(req.body?.folder || req.query?.folder || 'kyc');
    const folder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '') || 'kyc';

    const results = await Promise.all(files.map((f) => this.uploadToStorage(f, folder)));
    ApiResponse.success(res, results, `${results.length} files uploaded successfully`, HttpStatus.CREATED);
  };
}
