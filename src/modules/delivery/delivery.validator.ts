import { z } from 'zod';

const optionalEmailSchema = z
  .string()
  .trim()
  .refine(
    (val) => val.length === 0 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    'Invalid email address format'
  )
  .optional();

const vehicleTypeInputSchema = z
  .string()
  .trim()
  .refine(
    (val) => val.length === 0 || ['BIKE', 'SCOOTER', 'EV', 'CYCLE'].includes(val.toUpperCase()),
    'vehicleType must be Bike, Scooter, EV, or Cycle'
  )
  .optional();

export const RequestDeliveryOtpSchema = z
  .object({
    mobileNumber: z.string().trim().min(10).max(16).optional(),
    phone: z.string().trim().min(10).max(16).optional(),
  })
  .refine((data) => Boolean(data.mobileNumber || data.phone), {
    message: 'Valid 10-digit mobileNumber is required',
    path: ['mobileNumber'],
  })
  .transform((data) => ({
    mobileNumber: (data.mobileNumber || data.phone || '').trim(),
  }));

export const VerifyDeliveryOtpSchema = z
  .object({
    mobileNumber: z.string().trim().min(10).max(16).optional(),
    phone: z.string().trim().min(10).max(16).optional(),
    otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  })
  .refine((data) => Boolean(data.mobileNumber || data.phone), {
    message: 'Valid 10-digit mobileNumber is required',
    path: ['mobileNumber'],
  })
  .transform((data) => ({
    mobileNumber: (data.mobileNumber || data.phone || '').trim(),
    otp: data.otp.trim(),
  }));

export const RefreshDeliveryTokenSchema = z.object({
  refreshToken: z.string().trim().min(1, 'refreshToken is required'),
});

export const DeliveryOnboardingSchema = z.object({
  id: z.string().trim().optional(),
  name: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(20).optional(),
  email: optionalEmailSchema,
  cityZone: z.string().trim().max(100).optional(),
  avatar: z.string().trim().max(500).optional(),
  vehicleType: vehicleTypeInputSchema,
  vehicleNumber: z.string().trim().max(30).optional(),
  drivingLicenseNumber: z.string().trim().max(40).optional(),
  rcNumber: z.string().trim().max(40).optional(),
  idProofNumber: z.string().trim().max(40).optional(),
  dlImagePath: z.string().trim().max(500).optional(),
  dlBackImagePath: z.string().trim().max(500).optional(),
  rcImagePath: z.string().trim().max(500).optional(),
  idImagePath: z.string().trim().max(500).optional(),
  accountHolderName: z.string().trim().max(120).optional(),
  bankName: z.string().trim().max(120).optional(),
  bankAccountNumber: z.string().trim().max(30).optional(),
  ifscCode: z.string().trim().max(15).optional(),
  upiId: z.string().trim().max(100).optional(),
});

export const DeliveryKycSubmitSchema = DeliveryOnboardingSchema;
export const UpdateDeliveryProfileSchema = DeliveryOnboardingSchema;

export const ToggleDutyStatusSchema = z.object({
  isOnline: z.boolean(),
});

export const UpdateRiderLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  bearing: z.number().min(0).max(360).optional(),
  orderId: z.string().trim().optional(),
});

export const UpdateDeliveryFcmTokenSchema = z.object({
  fcmToken: z.string().trim().min(10, 'Valid FCM token is required').max(500),
});

export type RequestDeliveryOtpInput = z.infer<typeof RequestDeliveryOtpSchema>;
export type VerifyDeliveryOtpInput = z.infer<typeof VerifyDeliveryOtpSchema>;
export type RefreshDeliveryTokenInput = z.infer<typeof RefreshDeliveryTokenSchema>;
export type DeliveryOnboardingInput = z.infer<typeof DeliveryOnboardingSchema>;
export type DeliveryKycSubmitInput = z.infer<typeof DeliveryKycSubmitSchema>;
export type UpdateDeliveryProfileInput = z.infer<typeof UpdateDeliveryProfileSchema>;
export type ToggleDutyStatusInput = z.infer<typeof ToggleDutyStatusSchema>;
export type UpdateRiderLocationInput = z.infer<typeof UpdateRiderLocationSchema>;
export type UpdateDeliveryFcmTokenInput = z.infer<typeof UpdateDeliveryFcmTokenSchema>;
