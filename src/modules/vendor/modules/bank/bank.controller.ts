import { Request, Response } from 'express';
import { VendorBankService } from './bank.service';
import { VendorRepository } from '../../vendor.repository';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { HttpStatus } from '../../../../common/constants/api-status';

export class VendorBankController {
  constructor(
    private readonly bankService: VendorBankService = new VendorBankService(),
    private readonly vendorRepo: VendorRepository = new VendorRepository()
  ) {}

  addBank = async (req: Request, res: Response): Promise<void> => {
    const vendorId = req.user!.userId;
    const bank = await this.bankService.addOrUpdateBank(vendorId, req.body);
    await this.vendorRepo.advanceOnboardingStep(vendorId, 'BANK_ADDED');
    ApiResponse.success(res, bank, 'Vendor bank details saved successfully', HttpStatus.CREATED);
  };

  getMyBanks = async (req: Request, res: Response): Promise<void> => {
    const vendorId = req.user!.userId;
    const data = await this.bankService.getMyBanks(vendorId);
    ApiResponse.success(res, data, 'Vendor bank accounts retrieved successfully', HttpStatus.OK);
  };

  updateBank = async (req: Request, res: Response): Promise<void> => {
    const vendorId = req.user!.userId;
    const updated = await this.bankService.updateBank(vendorId, req.params.id, req.body);
    ApiResponse.success(res, updated, 'Vendor bank details updated successfully', HttpStatus.OK);
  };
}
