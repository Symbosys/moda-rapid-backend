import { NotFoundError } from '../../../../common/errors/app-error';
import { VendorBankRepository, VendorBankRecord } from './bank.repository';
import { AddVendorBankInput, UpdateVendorBankInput } from './bank.validator';

export class VendorBankService {
  constructor(private readonly bankRepo: VendorBankRepository = new VendorBankRepository()) {}

  async addOrUpdateBank(vendorId: string, input: AddVendorBankInput): Promise<VendorBankRecord> {
    return this.bankRepo.upsertPrimary(vendorId, input);
  }

  async getMyBanks(vendorId: string): Promise<{ primaryBank: VendorBankRecord | null; accounts: VendorBankRecord[] }> {
    const accounts = await this.bankRepo.listByVendorId(vendorId);
    const primaryBank = accounts.find((a) => a.isPrimary) || accounts[0] || null;
    return { primaryBank, accounts };
  }

  async updateBank(
    vendorId: string,
    bankId: string,
    input: UpdateVendorBankInput
  ): Promise<VendorBankRecord> {
    const updated = await this.bankRepo.updateBank(vendorId, bankId, input);
    if (!updated) {
      throw new NotFoundError(`Bank account '${bankId}' not found for vendor`);
    }
    return updated;
  }
}
