import { z } from 'zod';

export const AddVendorBankSchema = z.object({
  accountHolderName: z.string().min(2, 'Account holder name is required').max(120),
  bankName: z.string().min(2, 'Bank name is required').max(120),
  accountNumber: z
    .string()
    .regex(/^\d{9,18}$/, 'Account number must be 9 to 18 digits'),
  ifscCode: z
    .string()
    .transform((v) => v.trim().toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Valid 11-character IFSC code is required')),
  branchName: z.string().max(120).optional(),
  accountType: z.enum(['SAVINGS', 'CURRENT', 'Savings Account', 'Current Account']).optional().default('SAVINGS'),
  signatureUrl: z.string().url('Signature URL must be a valid URL').optional(),
  isPrimary: z.boolean().optional().default(true),
});

export const UpdateVendorBankSchema = AddVendorBankSchema.partial();

export type AddVendorBankInput = z.infer<typeof AddVendorBankSchema>;
export type UpdateVendorBankInput = z.infer<typeof UpdateVendorBankSchema>;
