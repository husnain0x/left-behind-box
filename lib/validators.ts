import { z } from "zod";
import { categories, isHotelDateTime } from "@/lib/register";
import { preferredLanguages } from "@/lib/staff-roles";
import {
  hasPrivateIdentifiers,
  mentionsWalletContents,
  privateDetailsHint,
  requiresSecureStorage,
  secureStoragePattern,
} from "@/lib/item-safety";

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name (at least 2 characters).").max(80, "Name must be 80 characters or fewer."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254, "Email address is too long."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer.")
    .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), {
      message: "Password must include at least one letter and one number.",
    }),
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(2, "Enter your name (at least 2 characters).").max(80, "Name must be 80 characters or fewer."),
  preferredLanguage: z.enum(preferredLanguages),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(128),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128, "New password must be 128 characters or fewer.")
    .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), {
      message: "New password must include at least one letter and one number.",
    }),
});

const optionalShortText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(max).nullable().optional(),
  );

export const foundItemUpdateSchema = z
  .object({
    category: z.enum(categories),
    description: z.string().trim().min(1, "Describe the item.").max(1000, "Description must be 1,000 characters or fewer."),
    shelf: z.string().trim().min(1, "Enter the storage shelf.").max(120, "Storage shelf must be 120 characters or fewer."),
    brand: optionalShortText(80),
    model: optionalShortText(80),
    color: optionalShortText(60),
    material: optionalShortText(60),
    distinguishingFeatures: optionalShortText(400),
  })
  .superRefine((data, ctx) => {
    const texts = [
      data.description,
      data.shelf,
      data.brand ?? "",
      data.model ?? "",
      data.color ?? "",
      data.material ?? "",
      data.distinguishingFeatures ?? "",
    ];
    if (texts.some(hasPrivateIdentifiers)) {
      ctx.addIssue({ code: "custom", path: ["description"], message: privateDetailsHint });
    }
    if (requiresSecureStorage(data.category) && !secureStoragePattern.test(data.shelf)) {
      ctx.addIssue({ code: "custom", path: ["shelf"], message: "Enter a secure storage reference such as SAFE-A-2." });
    }
    if (data.category === "Wallet" && mentionsWalletContents(`${data.description} ${data.distinguishingFeatures ?? ""}`)) {
      ctx.addIssue({ code: "custom", path: ["description"], message: "Describe the wallet’s exterior only." });
    }
  });

export const foundItemCreateApiSchema = z
  .object({
    category: z.enum(categories),
    description: z.string().trim().max(1000).default(""),
    foundAt: z.string().refine(isHotelDateTime, "Enter a valid hotel date and time (YYYY-MM-DDTHH:MM)."),
    location: z.string().trim().min(1).max(100),
    shelf: z.string().trim().min(1).max(120),
    stayId: z.string().trim().max(100).nullable().optional().default(null),
    highValue: z.boolean().optional().default(false),
    sensitive: z.boolean().optional().default(false),
    brand: optionalShortText(80),
    model: optionalShortText(80),
    color: optionalShortText(60),
    material: optionalShortText(60),
    distinguishingFeatures: optionalShortText(400),
  })
  .superRefine((data, ctx) => {
    const effectiveDescription = requiresSecureStorage(data.category)
      ? "Held in secure storage."
      : data.description;
    if (!effectiveDescription) {
      ctx.addIssue({ code: "custom", path: ["description"], message: "Describe the item." });
    }
    if (data.location === "lobby" && data.stayId) {
      ctx.addIssue({ code: "custom", path: ["stayId"], message: "Lobby items cannot link directly to a room stay." });
    }
    const texts = [
      effectiveDescription,
      data.shelf,
      data.brand ?? "",
      data.model ?? "",
      data.color ?? "",
      data.material ?? "",
      data.distinguishingFeatures ?? "",
    ];
    if (texts.some(hasPrivateIdentifiers)) {
      ctx.addIssue({ code: "custom", path: ["description"], message: privateDetailsHint });
    }
    if (requiresSecureStorage(data.category) && !secureStoragePattern.test(data.shelf)) {
      ctx.addIssue({ code: "custom", path: ["shelf"], message: "Enter a secure storage reference such as SAFE-A-2." });
    }
    if (data.category === "Wallet" && mentionsWalletContents(`${effectiveDescription} ${data.distinguishingFeatures ?? ""}`)) {
      ctx.addIssue({ code: "custom", path: ["description"], message: "Describe the wallet’s exterior only." });
    }
  });

export const lostReportInputSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your name.").max(120, "Name must be 120 characters or fewer."),
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
    category: z.enum(categories),
    lostOn: z.string().refine((value) => isHotelDateTime(`${value}T00:00`), "Enter a valid date lost."),
    location: z.string().trim().min(1, "Enter where you last saw the item.").max(120),
    description: z.string().trim().max(1000).default(""),
    brand: optionalShortText(80),
    model: optionalShortText(80),
    color: optionalShortText(60),
    material: optionalShortText(60),
    distinguishingFeatures: optionalShortText(400),
  })
  .superRefine((data, ctx) => {
    if (!requiresSecureStorage(data.category) && !data.description) {
      ctx.addIssue({ code: "custom", path: ["description"], message: "Describe the lost item." });
    }
    const texts = [
      data.name,
      data.location,
      data.description,
      data.brand ?? "",
      data.model ?? "",
      data.color ?? "",
      data.material ?? "",
      data.distinguishingFeatures ?? "",
    ];
    if (texts.some(hasPrivateIdentifiers)) {
      ctx.addIssue({ code: "custom", path: ["description"], message: privateDetailsHint });
    }
    if (data.category === "Wallet" && mentionsWalletContents(`${data.description} ${data.distinguishingFeatures ?? ""}`)) {
      ctx.addIssue({ code: "custom", path: ["description"], message: "Describe the wallet’s exterior only." });
    }
  });

export const aiMatchRequestSchema = z.object({
  reportId: z.string().uuid("Invalid report ID."),
  forceRefresh: z.boolean().optional().default(false),
});

export const aiFeedbackSchema = z.object({
  candidateId: z.string().uuid("Invalid candidate ID."),
  decision: z.enum(["pending", "confirmed", "rejected"]).optional(),
  useful: z.boolean().optional(),
  note: z.string().trim().max(500, "Feedback note must be 500 characters or fewer.").optional().nullable(),
});

export const clarifyRequestSchema = z
  .object({
    question: z.string().trim().min(8, "Write a clear question (at least 8 characters).").max(1000, "Question must be 1,000 characters or fewer."),
    sourceRunId: z.string().uuid().optional().nullable(),
    aiGenerated: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (hasPrivateIdentifiers(data.question)) {
      ctx.addIssue({ code: "custom", path: ["question"], message: privateDetailsHint });
    }
  });

export const guestClarificationReplySchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{32,64}$/, "Invalid tracking token."),
    clarificationId: z.string().uuid("Invalid clarification reference."),
    answer: z.string().trim().min(2, "Please provide additional details.").max(2000, "Reply must be 2,000 characters or fewer."),
  })
  .superRefine((data, ctx) => {
    if (hasPrivateIdentifiers(data.answer)) {
      ctx.addIssue({ code: "custom", path: ["answer"], message: privateDetailsHint });
    }
  });

// Structured Level 3 AI Output Schema validated on every model response before persistence.
export const aiCandidateOutputSchema = z.object({
  itemId: z.string().regex(/^LF-\d{4,19}$/),
  similarityScore: z.number().min(0).max(100).transform((n) => Math.round(n)),
  confidenceLevel: z.enum(["high", "medium", "low"]),
  matchingAttributes: z.array(z.string().trim().min(1).max(220)).max(8),
  conflictingAttributes: z.array(z.string().trim().min(1).max(220)).max(8),
  missingInformation: z.array(z.string().trim().min(1).max(220)).max(8),
  reason: z.string().trim().min(5).max(500),
  recommendedNextAction: z.enum([
    "invite_to_claim",
    "request_clarification",
    "verify_in_person_manager",
    "verify_unlock_at_pickup",
    "manual_review",
  ]),
});

export const aiExtractedAttributesSchema = z.object({
  itemType: z.string().trim().max(120).nullable().optional().default(null),
  color: z.string().trim().max(80).nullable().optional().default(null),
  brand: z.string().trim().max(80).nullable().optional().default(null),
  model: z.string().trim().max(80).nullable().optional().default(null),
  material: z.string().trim().max(80).nullable().optional().default(null),
  distinguishingMarks: z.array(z.string().trim().max(160)).max(6).optional().default([]),
  locationNormalized: z.string().trim().max(120).nullable().optional().default(null),
  languageDetected: z.string().trim().max(40).optional().default("English"),
});

export const aiMatchModelOutputSchema = z.object({
  analysisStatus: z.enum([
    "match_suggested",
    "ambiguous",
    "no_reliable_match",
    "insufficient_detail",
  ]),
  extractedAttributes: aiExtractedAttributesSchema,
  candidates: z.array(aiCandidateOutputSchema).max(5),
  isAmbiguous: z.boolean(),
  ambiguityReason: z.string().trim().max(400).nullable().optional().default(null),
  clarifyingQuestion: z.string().trim().max(400).nullable().optional().default(null),
  recommendedOverallAction: z.string().trim().min(5).max(300),
});

export type AiMatchModelOutput = z.infer<typeof aiMatchModelOutputSchema>;
export type AiCandidateOutput = z.infer<typeof aiCandidateOutputSchema>;

export function firstZodError(error: z.ZodError) {
  return error.issues[0]?.message ?? "Check your input and try again.";
}
