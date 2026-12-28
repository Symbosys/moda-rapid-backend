import { z } from 'zod';

export const deliveryPartnerIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const updateDeliveryStatusSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'BLOCKED']),
  reason: z.string().trim().max(500).optional(),
});

export const createGigSchema = z.object({
  date: z.string().trim().min(8).max(20),
  slots: z
    .array(
      z.object({
        startTime: z.string().trim().min(4).max(10),
        endTime: z.string().trim().min(4).max(10),
        hourlyRate: z.coerce.number().positive(),
        totalCapacity: z.coerce.number().int().min(1).default(10),
      })
    )
    .min(1),
});

export const updateGigSlotSchema = z.object({
  startTime: z.string().trim().min(4).max(10).optional(),
  endTime: z.string().trim().min(4).max(10).optional(),
  hourlyRate: z.coerce.number().positive().optional(),
  totalCapacity: z.coerce.number().int().min(1).optional(),
});

export const slotIdParamSchema = z.object({
  slotId: z.string().trim().min(1),
});
