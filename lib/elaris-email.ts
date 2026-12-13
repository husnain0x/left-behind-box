import "server-only";

import { sendResendEmail, testRecipientError } from "@/lib/resend";

/**
 * Branded Élaris Hotels email helper built on top of the existing fail-closed
 * Resend demo-recipient guard (`CLAIM_TEST_RECIPIENT`).
 * Email failures or demo-recipient restrictions NEVER corrupt booking records.
 */
export async function sendElarisNotificationEmail(params: {
  to: string;
  idempotencyKey: string;
  subject: string;
  heading: string;
  lines: string[];
  ctaLabel?: string;
  ctaUrl?: string;
}): Promise<{ delivered: boolean; reason?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.CLAIM_FROM_EMAIL?.trim();
  if (!apiKey || !from) {
    return { delivered: false, reason: "Email transport not configured." };
  }

  const guardError = testRecipientError([params.to]);
  if (guardError) {
    return { delivered: false, reason: "Recipient outside demo allowlist (saved as in-app notification)." };
  }

  const textBody = [
    "ÉLARIS HOTELS — Every Stay, Extraordinary.",
    "==========================================",
    params.heading,
    "",
    ...params.lines,
    ...(params.ctaLabel && params.ctaUrl ? ["", `${params.ctaLabel}: ${params.ctaUrl}`] : []),
    "",
    "This is a demonstration notification from Élaris Hotels & Left-Behind Box.",
  ].join("\n");

  try {
    const res = await sendResendEmail(apiKey, params.idempotencyKey, {
      from,
      to: [params.to],
      subject: params.subject,
      text: textBody,
    });
    return { delivered: res.ok, reason: res.ok ? undefined : `HTTP ${res.status}` };
  } catch {
    return { delivered: false, reason: "Email provider temporarily unavailable." };
  }
}
