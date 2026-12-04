import { z } from 'zod';

export const SubmitVendorKycSchema = z.object({
  storeId: z.string().optional(),
  aadhaarNumber: z.string().regex(/^\d{12}$/, 'Aadhaar must be 12 digits'),
  aadhaarFrontUrl: z.string().url('Aadhaar front photo URL is required'),
  aadhaarBackUrl: z.string().url('Aadhaar back photo URL is required'),
  panNumber: z
    .string()
    .transform((v) => v.trim().toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'Valid 10-character PAN is required')),
  panDocumentUrl: z.string().url('PAN document URL is required'),
  gstinNumber: z.string().min(15).max(15).optional(),
  gstCertificateUrl: z.string().url().optional(),
  tradeLicenseUrl: z.string().url().optional(),
  cancelledChequeUrl: z.string().url().optional(),
  storeFrontPhotoUrl: z.string().url().optional(),
  storeInsidePhotoUrl: z.string().url().optional(),
  brandAuthorizationUrl: z.string().url().optional(),
  signatureUrl: z.string().url().optional(),
  // Optional inline bank details (if not already added via /v1/vendor/bank)
  bankAccountNumber: z.string().min(9).max(18).optional(),
  bankIfscCode: z.string().min(11).max(11).optional(),
  bankBeneficiaryName: z.string().min(2).max(100).optional(),
  bankName: z.string().min(2).max(120).optional(),
});

export const UpdateKycStatusSchema = z.object({
  status: z.enum(['PENDING', 'VERIFIED', 'REJECTED']),
  rejectionReason: z.string().optional(),
});

export type SubmitVendorKycInput = z.infer<typeof SubmitVendorKycSchema>;
export type UpdateKycStatusInput = z.infer<typeof UpdateKycStatusSchema>;
