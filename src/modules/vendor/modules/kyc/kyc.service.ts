import { VendorKycRepository } from './kyc.repository';
import { SubmitVendorKycInput, UpdateKycStatusInput } from './kyc.validator';
import { NotFoundError } from '../../../../common/errors/app-error';
import { VendorRepository } from '../../vendor.repository';
import { VendorBankRepository } from '../bank/bank.repository';
import { VendorNotificationService } from '../notifications/notification.service';

export class VendorKycService {
  constructor(
    private readonly kycRepo: VendorKycRepository = new VendorKycRepository(),
    private readonly vendorRepo: VendorRepository = new VendorRepository(),
    private readonly bankRepo: VendorBankRepository = new VendorBankRepository(),
    private readonly notificationService: VendorNotificationService = new VendorNotificationService()
  ) {}

  async submitKyc(vendorId: string, input: SubmitVendorKycInput) {
    const vendor = await this.vendorRepo.findById(vendorId);
    const resolvedStoreId = input.storeId || vendor?.storeId || undefined;

    if (
      input.bankAccountNumber &&
      input.bankIfscCode &&
      input.bankBeneficiaryName
    ) {
      await this.bankRepo.upsertPrimary(vendorId, {
        accountHolderName: input.bankBeneficiaryName,
        bankName: input.bankName || 'Partner Bank',
        accountNumber: input.bankAccountNumber,
        ifscCode: input.bankIfscCode.trim().toUpperCase(),
        accountType: 'SAVINGS',
        signatureUrl: input.signatureUrl,
        isPrimary: true,
      });
    }

    const record = await this.kycRepo.saveKyc(vendorId, {
      ...input,
      storeId: resolvedStoreId,
    });

    await this.vendorRepo.setApprovalStatus(vendorId, 'PENDING', 'KYC_SUBMITTED');

    await this.notificationService.createNotification({
      vendorId,
      title: 'Application Under Verification',
      message:
        'Your KYC documents and store details have been submitted and are currently under review.',
      type: 'system',
    });

    return record;
  }

  async getKycStatus(vendorId: string, storeId?: string) {
    let kyc = storeId ? await this.kycRepo.findByStoreId(storeId) : null;
    if (!kyc) {
      kyc = await this.kycRepo.findByVendorId(vendorId);
    }

    const vendor = await this.vendorRepo.findById(vendorId);
    const primaryBank = await this.bankRepo.findPrimaryByVendorId(vendorId);

    if (!kyc) {
      return {
        status: vendor?.approvalStatus || 'PENDING_SUBMISSION',
        onboardingStep: vendor?.onboardingStep || 'OTP_VERIFIED',
        isComplete: false,
        bankAdded: Boolean(primaryBank),
        storeAdded: Boolean(vendor?.storeId),
        message: 'KYC documents not yet submitted for this store',
      };
    }

    return {
      id: kyc.id,
      storeId: kyc.storeId || vendor?.storeId || null,
      status: kyc.status,
      onboardingStep: vendor?.onboardingStep || 'KYC_SUBMITTED',
      isComplete: kyc.status === 'VERIFIED',
      bankAdded: Boolean(primaryBank),
      storeAdded: Boolean(vendor?.storeId),
      gstinNumber: kyc.gstinNumber,
      panNumber: kyc.panNumber,
      signatureUrl: kyc.signatureUrl,
      rejectionReason: kyc.rejectionReason,
      updatedAt: kyc.updatedAt,
    };
  }

  async updateKycStatus(storeOrVendorId: string, input: UpdateKycStatusInput) {
    const updated = await this.kycRepo.updateStatus(storeOrVendorId, input);
    if (!updated) {
      throw new NotFoundError(`KYC record for '${storeOrVendorId}' not found`);
    }

    await this.vendorRepo.setApprovalStatus(
      updated.vendorId,
      input.status,
      input.status === 'VERIFIED' ? 'COMPLETED' : undefined
    );

    await this.notificationService.createNotification({
      vendorId: updated.vendorId,
      title:
        input.status === 'VERIFIED'
          ? 'Store Approved!'
          : input.status === 'REJECTED'
          ? 'KYC Verification Rejected'
          : 'KYC Status Updated',
      message:
        input.status === 'VERIFIED'
          ? 'Congratulations! Your store is now live on ModaRappid and ready for orders.'
          : input.rejectionReason || `Your verification status is now ${input.status}.`,
      type: 'system',
    });

    return updated;
  }
}
