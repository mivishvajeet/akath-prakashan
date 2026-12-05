import { z } from 'zod';

export const INDIAN_PHONE_RE = /^[6-9][0-9]{9}$/;
export const INDIAN_PIN_RE = /^[1-9][0-9]{5}$/;
export const SAFE_ID_RE = /^[a-zA-Z0-9_\-]+$/;

export const phoneOtpRequestSchema = z.object({
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, '').slice(-10))
    .refine((v) => INDIAN_PHONE_RE.test(v), {
      message: 'Please enter a valid 10-digit Indian mobile number starting with 6-9.',
    }),
  lang: z.enum(['mr', 'en']).optional().default('en'),
});

export const phoneOtpVerifySchema = z.object({
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, '').slice(-10))
    .refine((v) => INDIAN_PHONE_RE.test(v), {
      message: 'Valid 10-digit Indian mobile number is required.',
    }),
  otp: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, 'OTP must be a 6-digit numeric code.'),
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(254).optional(),
  guestCart: z
    .array(
      z.object({
        bookId: z.string().min(2).max(128).regex(SAFE_ID_RE),
        quantity: z.number().int().min(1).max(20),
      })
    )
    .max(30)
    .optional(),
});

export const firebasePhoneSessionSchema = z.object({
  idToken: z.string().min(20).max(8000),
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, '').slice(-10))
    .refine((v) => INDIAN_PHONE_RE.test(v), {
      message: 'Valid 10-digit Indian phone number required.',
    }),
  name: z.string().trim().min(2).max(120).optional(),
  guestCart: z
    .array(
      z.object({
        bookId: z.string().min(2).max(128).regex(SAFE_ID_RE),
        quantity: z.number().int().min(1).max(20),
      })
    )
    .max(30)
    .optional(),
});

export const cashfreePaymentCreateSchema = z.object({
  orderId: z.string().min(2).max(128).regex(SAFE_ID_RE),
  channel: z.enum(['intent', 'qrcode', 'collect']).default('qrcode'),
  upiId: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-zA-Z0-9._\-]+@[a-zA-Z0-9._\-]+$/, 'Invalid UPI ID format')
    .optional(),
  guestAccessToken: z.string().min(8).max(256).optional(),
  deviceType: z.enum(['mobile', 'desktop']).optional().default('desktop'),
});

export const cashfreeReconcileSchema = z.object({
  guestAccessToken: z.string().min(8).max(256).optional(),
  simulateOutcome: z.enum(['success', 'failed', 'expired']).optional(),
});

export const inventoryAdjustZodSchema = z.object({
  bookId: z.string().min(2).max(128).regex(SAFE_ID_RE),
  delta: z.number().int().min(-10000).max(10000).refine((n) => n !== 0, {
    message: 'Adjustment delta must be non-zero.',
  }),
  reason: z.string().trim().min(2).max(240),
  lowStockThreshold: z.number().int().min(0).max(1000).optional(),
});

export const manuscriptAttachmentMetaSchema = z.object({
  attachmentPath: z.string().trim().min(3).max(300),
  attachmentFileName: z.string().trim().min(1).max(160),
  attachmentMimeType: z.enum([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'image/jpeg',
    'image/png',
    'image/webp',
  ]),
  attachmentSizeBytes: z.number().int().min(1).max(15 * 1024 * 1024),
});
