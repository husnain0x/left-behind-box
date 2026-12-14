import { z } from "zod";
import { hasPrivateIdentifiers } from "@/lib/item-safety";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string) {
  if (!isoDateRegex.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export function nightsBetween(checkInDate: string, checkOutDate: string): number {
  const start = Date.parse(`${checkInDate}T00:00:00Z`);
  const end = Date.parse(`${checkOutDate}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / (24 * 60 * 60 * 1000));
}

export const guestRegisterSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name (at least 2 characters).").max(80),
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password must be 128 characters or fewer.")
      .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Include at least one letter and one number."),
    confirmPassword: z.string().optional(),
    phone: z
      .string()
      .trim()
      .max(32)
      .optional()
      .nullable()
      .refine((v) => !v || /^[+\d\s().-]{7,32}$/.test(v), "Enter a valid phone number."),
    termsAccepted: z.boolean().refine((v) => v === true, "Please accept the Terms and Privacy Policy."),
    marketingOptIn: z.boolean().optional().default(false),
  })
  .refine((d) => d.confirmPassword === undefined || d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export const guestLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  password: z.string().min(1, "Enter your password.").max(128),
  rememberMe: z.boolean().optional().default(true),
});

export const guestPasswordResetRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
});

export const guestPasswordResetConfirmSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128)
    .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Include at least one letter and one number."),
});

export const guestProfileUpdateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80),
  phone: z
    .string()
    .trim()
    .max(32)
    .optional()
    .nullable()
    .refine((v) => !v || /^[+\d\s().-]{7,32}$/.test(v), "Enter a valid phone number."),
  preferredLanguage: z.enum(["en", "ur", "ur-Latn"]).default("en"),
  bedPreference: z.enum(["king", "twin", "suite", "no_preference"]).nullable().optional(),
  floorPreference: z.enum(["high", "mid", "low", "no_preference"]).nullable().optional(),
  quietRoomPreferred: z.boolean().optional().default(false),
  accessibilityNotes: z.string().trim().max(300).optional().nullable(),
});

export const availabilitySearchSchema = z
  .object({
    checkInDate: z.string().refine(isValidIsoDate, "Choose a valid check-in date (YYYY-MM-DD)."),
    checkOutDate: z.string().refine(isValidIsoDate, "Choose a valid checkout date (YYYY-MM-DD)."),
    adults: z.coerce.number().int().min(1, "At least 1 adult is required.").max(8, "Maximum 8 adults per search."),
    children: z.coerce.number().int().min(0).max(6).default(0),
    roomTypeId: z.string().trim().max(80).optional(),
    quietPreferred: z.boolean().optional(),
    accessibleRequired: z.boolean().optional(),
    highFloorPreferred: z.boolean().optional(),
  })
  .refine((d) => d.checkInDate < d.checkOutDate, {
    path: ["checkOutDate"],
    message: "Checkout date must be after check-in date.",
  })
  .refine((d) => nightsBetween(d.checkInDate, d.checkOutDate) <= 60, {
    path: ["checkOutDate"],
    message: "Online reservations support up to 60 nights.",
  });

export const createReservationSchema = z
  .object({
    roomId: z.string().trim().min(1, "Select a room.").max(32),
    checkInDate: z.string().refine(isValidIsoDate, "Choose a valid check-in date."),
    checkOutDate: z.string().refine(isValidIsoDate, "Choose a valid checkout date."),
    adults: z.coerce.number().int().min(1).max(8),
    children: z.coerce.number().int().min(0).max(6).default(0),
    specialRequests: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .nullable()
      .refine((v) => !v || !hasPrivateIdentifiers(v), "Do not enter card numbers, PINs, or passport numbers."),
    aiRunId: z.string().uuid().optional().nullable(),
    promotionCode: z.string().trim().max(40).optional().nullable(),
    holdId: z.string().uuid().optional().nullable(),
    paymentMode: z
      .enum(["pay_at_property_demo", "sandbox_card", "safepay_sandbox_card", "safepay_sandbox_wallet", "safepay_sandbox_raast"])
      .optional()
      .default("pay_at_property_demo"),
  })
  .refine((d) => d.checkInDate < d.checkOutDate, {
    path: ["checkOutDate"],
    message: "Checkout date must be after check-in date.",
  })
  .refine((d) => nightsBetween(d.checkInDate, d.checkOutDate) <= 60, {
    path: ["checkOutDate"],
    message: "Online reservations support up to 60 nights.",
  });

export const modifyReservationSchema = z
  .object({
    checkInDate: z.string().refine(isValidIsoDate, "Choose a valid check-in date."),
    checkOutDate: z.string().refine(isValidIsoDate, "Choose a valid checkout date."),
    adults: z.coerce.number().int().min(1).max(8),
    children: z.coerce.number().int().min(0).max(6).default(0),
    specialRequests: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .nullable()
      .refine((v) => !v || !hasPrivateIdentifiers(v), "Do not enter card numbers, PINs, or passport numbers."),
  })
  .refine((d) => d.checkInDate < d.checkOutDate, {
    path: ["checkOutDate"],
    message: "Checkout date must be after check-in date.",
  })
  .refine((d) => nightsBetween(d.checkInDate, d.checkOutDate) <= 60, {
    path: ["checkOutDate"],
    message: "Online reservations support up to 60 nights.",
  });

export const cancelReservationSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const aiReservationRequestSchema = z.object({
  prompt: z.string().trim().min(3, "Describe your preferred stay or room requirements.").max(1200),
  sessionId: z.string().uuid().optional().nullable(),
  checkInDate: z.string().refine((v) => !v || isValidIsoDate(v), "Invalid check-in date.").optional().nullable(),
  checkOutDate: z.string().refine((v) => !v || isValidIsoDate(v), "Invalid checkout date.").optional().nullable(),
  adults: z.coerce.number().int().min(1).max(8).optional().nullable(),
  children: z.coerce.number().int().min(0).max(6).optional().nullable(),
});

export const aiReservationExtractionSchema = z.object({
  checkInDate: z.string().nullable().optional(),
  checkOutDate: z.string().nullable().optional(),
  adults: z.number().int().min(1).max(12).nullable().optional(),
  children: z.number().int().min(0).max(8).nullable().optional(),
  bedPreference: z.enum(["king", "twin", "suite", "any"]).nullable().optional(),
  floorPreference: z.enum(["high", "mid", "low", "any"]).nullable().optional(),
  quietPreferred: z.boolean().nullable().optional(),
  accessibleRequired: z.boolean().nullable().optional(),
  roomTypeHint: z.string().max(80).nullable().optional(),
  viewPreference: z.string().max(80).nullable().optional(),
  purposeOfStay: z.string().max(120).nullable().optional(),
  wantOffer: z.boolean().nullable().optional(),
  flexibleDates: z.boolean().nullable().optional(),
  languageDetected: z.string().max(40).default("English"),
  missingCriticalFields: z.array(z.string().max(60)).max(6).default([]),
  clarifyingQuestion: z.string().max(400).nullable().optional(),
});

export type AiReservationExtraction = z.infer<typeof aiReservationExtractionSchema>;

export const aiReservationRankingSchema = z.object({
  recommendations: z
    .array(
      z.object({
        roomId: z.string().min(1).max(32),
        fitScore: z.number().min(0).max(100),
        headline: z.string().min(3).max(140),
        matchedPreferences: z.array(z.string().max(120)).max(6).default([]),
        tradeoffs: z.array(z.string().max(120)).max(4).default([]),
        explanation: z.string().min(5).max(500),
      }),
    )
    .max(5),
  summaryNote: z.string().max(400).optional(),
  followUpQuestion: z.string().max(300).nullable().optional(),
});

export type AiReservationRanking = z.infer<typeof aiReservationRankingSchema>;

export const staffReservationActionSchema = z.object({
  action: z.enum(["check_in", "check_out", "cancel", "no_show"]),
  note: z.string().trim().max(400).optional(),
});

export const roomOperationalUpdateSchema = z.object({
  operationalStatus: z.enum(["available", "maintenance", "out_of_service"]).optional(),
  isReservable: z.boolean().optional(),
  housekeepingStatus: z.enum(["inspected", "clean", "turnover", "occupied"]).optional(),
  notes: z.string().trim().max(400).nullable().optional(),
});

export const roomBlockCreateSchema = z
  .object({
    roomId: z.string().trim().min(1).max(32),
    startDate: z.string().refine(isValidIsoDate, "Choose a valid block start date."),
    endDate: z.string().refine(isValidIsoDate, "Choose a valid block end date."),
    reason: z.string().trim().min(2, "Provide a brief reason.").max(240),
  })
  .refine((d) => d.startDate < d.endDate, {
    path: ["endDate"],
    message: "End date must be after start date.",
  });

export const contactInquirySchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  subject: z.string().trim().min(3, "Enter a subject.").max(120),
  message: z.string().trim().min(10, "Please share at least 10 characters.").max(2000),
});

export const priceQuoteSchema = z
  .object({
    roomTypeId: z.string().trim().min(1).max(80),
    checkInDate: z.string().refine(isValidIsoDate, "Choose a valid check-in date."),
    checkOutDate: z.string().refine(isValidIsoDate, "Choose a valid checkout date."),
    promotionCode: z.string().trim().max(40).optional().nullable(),
    paymentMethod: z
      .enum(["pay_at_property_demo", "safepay_sandbox_card", "safepay_sandbox_wallet", "safepay_sandbox_raast"])
      .optional()
      .nullable(),
  })
  .refine((d) => d.checkInDate < d.checkOutDate, { path: ["checkOutDate"], message: "Checkout date must be after check-in date." });

export const createHoldSchema = z
  .object({
    roomId: z.string().trim().min(1).max(32),
    checkInDate: z.string().refine(isValidIsoDate, "Choose a valid check-in date."),
    checkOutDate: z.string().refine(isValidIsoDate, "Choose a valid checkout date."),
    adults: z.coerce.number().int().min(1).max(8),
    children: z.coerce.number().int().min(0).max(6).default(0),
    specialRequests: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .nullable()
      .refine((v) => !v || !hasPrivateIdentifiers(v), "Do not enter card numbers, PINs, or passport numbers."),
    promotionCode: z.string().trim().max(40).optional().nullable(),
    paymentMethod: z
      .enum(["pay_at_property_demo", "safepay_sandbox_card", "safepay_sandbox_wallet", "safepay_sandbox_raast"])
      .optional()
      .nullable(),
    aiRunId: z.string().uuid().optional().nullable(),
  })
  .refine((d) => d.checkInDate < d.checkOutDate, { path: ["checkOutDate"], message: "Checkout date must be after check-in date." });

export const updateHoldSchema = z.object({
  promotionCode: z.string().trim().max(40).optional().nullable(),
  paymentMethod: z
    .enum(["pay_at_property_demo", "safepay_sandbox_card", "safepay_sandbox_wallet", "safepay_sandbox_raast"])
    .optional()
    .nullable(),
  specialRequests: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .refine((v) => !v || !hasPrivateIdentifiers(v), "Do not enter card numbers, PINs, or passport numbers."),
});

export const paymentInitiateSchema = z.object({
  holdId: z.string().uuid("A valid temporary room hold is required before checkout."),
  method: z.enum(["pay_at_property_demo", "safepay_sandbox_card", "safepay_sandbox_wallet", "safepay_sandbox_raast"]),
  idempotencyKey: z.string().trim().min(8).max(120),
  promotionCode: z.string().trim().max(40).optional().nullable(),
  specialRequests: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .refine((v) => !v || !hasPrivateIdentifiers(v), "Do not enter card numbers, PINs, or passport numbers."),
});

export const sandboxCheckoutCompleteSchema = z.object({
  providerReference: z.string().trim().min(6).max(80),
  checkoutSessionToken: z.string().trim().min(10).max(120),
  outcome: z.enum(["capture", "fail"]),
  maskedLabel: z.string().trim().max(60).optional(),
  failureReason: z.string().trim().max(200).optional(),
});
