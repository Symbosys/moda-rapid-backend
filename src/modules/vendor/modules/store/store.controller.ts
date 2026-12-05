import { Request, Response } from 'express';
import { VendorStoreService } from './store.service';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { HttpStatus } from '../../../../common/constants/api-status';

export class VendorStoreController {
  constructor(private readonly storeService: VendorStoreService = new VendorStoreService()) {}

  createStore = async (req: Request, res: Response): Promise<void> => {
    const store = await this.storeService.createStore(req.user!.userId, req.body);
    ApiResponse.success(res, store, 'Vendor store created successfully', HttpStatus.CREATED);
  };

  getMyStore = async (req: Request, res: Response): Promise<void> => {
    const storeId = (req.query.storeId as string) || undefined;
    const store = await this.storeService.getStoreByVendorId(req.user!.userId, storeId);
    ApiResponse.success(res, store, 'Vendor store details fetched successfully', HttpStatus.OK);
  };

  getMyStores = async (req: Request, res: Response): Promise<void> => {
    const stores = await this.storeService.getStoresByVendorId(req.user!.userId);
    ApiResponse.success(res, stores, 'Vendor stores fetched successfully', HttpStatus.OK);
  };

  selectStore = async (req: Request, res: Response): Promise<void> => {
    const store = await this.storeService.selectActiveStore(req.user!.userId, req.params.id);
    ApiResponse.success(res, store, 'Active store switched successfully', HttpStatus.OK);
  };

  updateStore = async (req: Request, res: Response): Promise<void> => {
    const store = await this.storeService.updateStore(req.user!.userId, req.params.id, req.body);
    ApiResponse.success(res, store, 'Vendor store updated successfully', HttpStatus.OK);
  };

  toggleStoreStatus = async (req: Request, res: Response): Promise<void> => {
    const { isOpen, openingTime, closingTime } = req.body;
    const store = await this.storeService.toggleStoreStatus(
      req.user!.userId,
      req.params.id,
      isOpen,
      openingTime,
      closingTime
    );
    ApiResponse.success(
      res,
      store,
      `Store is now ${isOpen ? 'OPEN' : 'CLOSED'} for orders`,
      HttpStatus.OK
    );
  };
}
