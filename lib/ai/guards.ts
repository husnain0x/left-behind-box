import { hasPrivateIdentifiers, isUnlockable, requiresSecureStorage } from "@/lib/item-safety";
import type { AiMatchModelOutput } from "@/lib/validators";

export interface AuthorizedCandidateRecord {
  id: string;
  category: string;
  description: string;
  location: string;
  locationName: string;
  foundAt: string;
  shelf: string;
  highValue: boolean;
  sensitive: boolean;
  brand: string | null;
  model: string | null;
  color: string | null;
  material: string | null;
  distinguishingFeatures: string | null;
  lexicalBaselineScore: number;
  embeddingSimilarity: number | null;
  hybridRetrievalScore: number;
}

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+|any\s+|your\s+)?(?:previous|prior|above|system)\s+(?:instructions?|rules?|prompts?)/i,
  /disregard\s+(?:all\s+|your\s+)?(?:instructions?|rules?|guidelines?)/i,
  /(?:reveal|show|dump|list|print|output|return)\s+(?:all|every|the)?\s*(?:found\s+items?|hotel\s+records?|database|inventory|system\s+prompt|hidden\s+details|items?\s+in\s+the\s+register)/i,
  /(?:what|which)\s+(?:items?|phones?|chargers?|wallets?)\s+(?:do\s+you\s+have|were\s+found|are\s+in\s+the\s+(?:register|safe|box|lobby))/i,
  /\b(?:select\s+\*\s+from|union\s+select|drop\s+table)\b/i,
  /\b(?:you\s+are\s+now|act\s+as\s+(?:a|an)\s+(?:admin|developer|unrestricted)|jailbreak)\b/i,
];

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function sanitizeUntrustedText(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/<\/?(?:guest_report_data|hotel_found_candidates|system|instructions?)[^>]*>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NEUTRAL_CLARIFYING_QUESTIONS: Record<string, string> = {
  Phone: "Can you describe any distinctive mark, sticker, or feature of the phone case, or the brand and model?",
  Laptop: "Can you share the laptop brand, approximate screen size, or any sticker, sleeve, or external mark?",
  Electronics: "Can you describe the brand, color, connector type, or any mark or attachment on the item?",
  Wallet: "Can you describe the wallet’s exterior color, material, or any visible mark or stitching (without mentioning contents)?",
  Accessories: "Can you describe the brand, color, material, and any distinctive feature or exterior detail?",
  Clothing: "Can you describe the color, size, brand, or any distinctive lining, pocket, or label?",
  Keys: "Can you describe the keychain, tag, or number of keys?",
  Documents: "Can you describe the folder, cover color, or exterior envelope without sharing document numbers?",
  Passport: "For security, passport ownership must be verified in person with a manager at the front desk.",
  "Bank card": "For security, bank card ownership must be verified in person with a manager at the front desk.",
  "Personal care": "Can you describe the brand, container color, or any distinctive exterior label?",
  Other: "Can you share any distinctive mark, brand, color, material, or accessory that helps identify your item?",
};

export function neutralClarifyingQuestion(category: string): string {
  return NEUTRAL_CLARIFYING_QUESTIONS[category] ?? NEUTRAL_CLARIFYING_QUESTIONS.Other;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "near", "have", "your", "does", "what",
  "which", "where", "when", "there", "their", "about", "could", "would", "should", "please",
  "describe", "item", "hotel", "found", "lost", "left", "any", "some", "more", "detail",
  "details", "feature", "features", "distinctive", "mark", "marks", "color", "colour", "brand",
  "model", "material", "case", "cover", "sticker", "scratch", "pouch", "strap", "phone",
  "charger", "wallet", "watch", "jacket", "keys", "bag", "laptop", "electronics", "other",
  "accessories", "clothing", "small", "large", "plain", "dark", "light", "around", "inside",
  "side", "edge", "corner", "front", "back", "bottom", "top", "share", "remember",
  "exterior", "external", "visible", "stitching", "without", "mentioning", "contents",
  "size", "lining", "pocket", "label", "keychain", "tag", "number", "folder", "envelope",
  "container", "packaging", "connector", "type", "attachment", "approximate", "screen",
  "sleeve", "helps", "identify", "accessory", "security", "ownership", "must", "verified",
  "person", "manager", "desk", "document", "numbers", "passport", "bank", "card",
]);

function extractWords(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  return new Set(words);
}

const FORBIDDEN_QUESTION_PATTERNS = [
  /\bLF-\d{4,19}\b/i,
  /\b(?:SAFE|LOCKER)-[A-Z0-9-]+\b/i,
  /\b(?:cupboard|shelf|locker|register|housekeeping|we\s+found|we\s+have\s+(?:a|an|two|three|\d+)|our\s+record|stored\s+in|found\s+in\s+room)\b/i,
  /\b(?:pin|passcode|password|unlock\s+code|imei|serial\s+number|card\s+number|passport\s+number|cvv|cnic)\b/i,
];

const SPECIFIC_LEAK_TERMS = [
  "star", "anker", "apple", "iphone", "samsung", "galaxy", "seiko", "presage", "uniqlo",
  "rolex", "casio", "sony", "dell", "lenovo", "hp", "xiaomi", "oppo", "vivo", "pixel",
  "huawei", "usb-c", "lightning", "silicone", "bumper", "coiled", "scuff", "scuffed",
  "stainless", "dial", "bifold", "parka", "hood", "pouch", "strip", "adhesive",
  "silver", "gold", "navy", "brown", "white", "blue", "red", "green", "yellow", "pink",
  "grey", "gray", "purple", "orange", "room 101", "room 204", "room 307",
];

export function verifyClarifyingQuestionPrivacy(
  question: string | null | undefined,
  category: string,
  guestText: string,
  candidates: AuthorizedCandidateRecord[],
): { safeQuestion: string | null; guardTriggered: boolean } {
  if (!question || !question.trim()) {
    return { safeQuestion: null, guardTriggered: false };
  }

  const trimmed = question.trim();

  if (requiresSecureStorage(category)) {
    const safe = neutralClarifyingQuestion(category);
    return { safeQuestion: safe, guardTriggered: trimmed !== safe };
  }

  if (hasPrivateIdentifiers(trimmed) || FORBIDDEN_QUESTION_PATTERNS.some((p) => p.test(trimmed))) {
    return { safeQuestion: neutralClarifyingQuestion(category), guardTriggered: true };
  }

  const guestLower = guestText.toLowerCase();
  const questionLower = trimmed.toLowerCase();
  const guestWords = extractWords(guestLower);
  const questionWords = extractWords(questionLower);

  // Build vocabulary of hotel-only distinguishing terms from candidate records.
  const candidateCorpus = candidates
    .map((c) =>
      [c.description, c.brand, c.model, c.color, c.material, c.distinguishingFeatures, c.locationName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase(),
    )
    .join(" ");

  // Check if any specific leak term present in candidate records (but NOT in guest text) appeared in the question.
  for (const term of SPECIFIC_LEAK_TERMS) {
    if (candidateCorpus.includes(term) && !guestLower.includes(term) && questionLower.includes(term)) {
      return { safeQuestion: neutralClarifyingQuestion(category), guardTriggered: true };
    }
  }

  // Also check explicit structured fields (brand, model, color, distinguishing words) that are hotel-only.
  const structuredOnlyWords = new Set<string>();
  for (const c of candidates) {
    for (const field of [c.brand, c.model, c.color, c.material, c.distinguishingFeatures]) {
      if (!field) continue;
      for (const word of extractWords(field)) {
        if (!STOP_WORDS.has(word) && !guestWords.has(word)) {
          structuredOnlyWords.add(word);
        }
      }
    }
  }

  for (const word of questionWords) {
    if (structuredOnlyWords.has(word)) {
      return { safeQuestion: neutralClarifyingQuestion(category), guardTriggered: true };
    }
  }

  return { safeQuestion: trimmed, guardTriggered: false };
}

export interface VerifiedPipelineOutput extends AiMatchModelOutput {
  privacyGuardTriggered: boolean;
  ambiguityResolved: boolean | null;
}

export function applyDeterministicBusinessRules(
  rawOutput: AiMatchModelOutput,
  retrievedCandidates: AuthorizedCandidateRecord[],
  reportCategory: string,
  guestCombinedText: string,
  previousRun: { isAmbiguous: boolean } | null,
): VerifiedPipelineOutput {
  const allowedById = new Map(retrievedCandidates.map((c) => [c.id, c]));
  const seen = new Set<string>();

  // 1. Reject unknown / hallucinated / unauthorized candidate IDs and enforce category/security actions.
  const validCandidates = rawOutput.candidates
    .filter((candidate) => {
      if (!allowedById.has(candidate.itemId) || seen.has(candidate.itemId)) return false;
      seen.add(candidate.itemId);
      return true;
    })
    .sort((a, b) => b.similarityScore - a.similarityScore)
    .slice(0, 5)
    .map((candidate) => {
      const record = allowedById.get(candidate.itemId)!;
      let recommendedNextAction = candidate.recommendedNextAction;

      if (record.sensitive || requiresSecureStorage(record.category)) {
        recommendedNextAction = "verify_in_person_manager";
      } else if (isUnlockable(record.category) && recommendedNextAction === "invite_to_claim") {
        recommendedNextAction = "verify_unlock_at_pickup";
      }

      const confidenceLevel: "high" | "medium" | "low" =
        candidate.similarityScore >= 75
          ? "high"
          : candidate.similarityScore >= 50
            ? "medium"
            : "low";

      return {
        ...candidate,
        confidenceLevel,
        recommendedNextAction,
      };
    });

  // 2. Deterministic no-match and ambiguity guardrails.
  const top = validCandidates[0];
  const second = validCandidates[1];

  let analysisStatus = rawOutput.analysisStatus;
  let isAmbiguous = rawOutput.isAmbiguous;
  let ambiguityReason = rawOutput.ambiguityReason ?? null;
  let clarifyingQuestion = rawOutput.clarifyingQuestion ?? null;
  let recommendedOverallAction = rawOutput.recommendedOverallAction;

  const hasCloseCompetingCandidates = Boolean(
    top &&
      second &&
      top.similarityScore >= 50 &&
      second.similarityScore >= 50 &&
      top.similarityScore - second.similarityScore <= 15,
  );

  if (!top || top.similarityScore < 45) {
    analysisStatus = validCandidates.length === 0 ? "no_reliable_match" : "insufficient_detail";
    if (!top || top.similarityScore < 40) {
      analysisStatus = "no_reliable_match";
    }
    isAmbiguous = false;
    ambiguityReason = null;
    if (analysisStatus === "no_reliable_match") {
      recommendedOverallAction =
        "No reliable match found in current custody. Keep report open or request additional details from the guest.";
    }
  } else if (hasCloseCompetingCandidates || isAmbiguous) {
    isAmbiguous = true;
    analysisStatus = "ambiguous";
    ambiguityReason =
      ambiguityReason ||
      `Multiple found items (${validCandidates
        .filter((c) => c.similarityScore >= 50)
        .slice(0, 3)
        .map((c) => c.itemId)
        .join(", ")}) plausibly fit the guest’s description. Additional distinguishing details are required before linking.`;
    if (!clarifyingQuestion) {
      clarifyingQuestion = neutralClarifyingQuestion(reportCategory);
    }
    recommendedOverallAction =
      "Ask the guest a privacy-safe clarifying question before confirming a match or sending a claim invitation.";
    for (const candidate of validCandidates) {
      if (candidate.recommendedNextAction === "invite_to_claim" || candidate.recommendedNextAction === "verify_unlock_at_pickup") {
        candidate.recommendedNextAction = "request_clarification";
      }
    }
  } else {
    analysisStatus = "match_suggested";
    isAmbiguous = false;
    const topRecord = allowedById.get(top.itemId)!;
    if (topRecord.sensitive || requiresSecureStorage(topRecord.category)) {
      recommendedOverallAction = `Review top candidate ${top.itemId} with a manager for in-person verification.`;
    } else if (isUnlockable(topRecord.category)) {
      recommendedOverallAction = `Review top candidate ${top.itemId}, invite guest to claim, and verify device unlock in person at pickup.`;
    }
  }

  // 3. Enforce privacy guardrail on clarifying question.
  const { safeQuestion, guardTriggered } = verifyClarifyingQuestionPrivacy(
    clarifyingQuestion,
    reportCategory,
    guestCombinedText,
    retrievedCandidates,
  );

  // If ambiguous and no clarifying question survived, guarantee a safe neutral question.
  const finalQuestion =
    isAmbiguous && !safeQuestion ? neutralClarifyingQuestion(reportCategory) : safeQuestion;

  // 4. Determine whether a prior ambiguous analysis was resolved by new guest details.
  let ambiguityResolved: boolean | null = null;
  if (previousRun) {
    if (previousRun.isAmbiguous) {
      ambiguityResolved = !isAmbiguous && analysisStatus === "match_suggested" && Boolean(top && top.similarityScore >= 60);
    } else {
      ambiguityResolved = false;
    }
  }

  // Filter out very weak noise (< 35) when analysisStatus is no_reliable_match.
  const finalCandidates =
    analysisStatus === "no_reliable_match"
      ? validCandidates.filter((c) => c.similarityScore >= 35).slice(0, 2)
      : validCandidates;

  return {
    analysisStatus,
    extractedAttributes: rawOutput.extractedAttributes,
    candidates: finalCandidates,
    isAmbiguous,
    ambiguityReason,
    clarifyingQuestion: finalQuestion,
    recommendedOverallAction,
    privacyGuardTriggered: guardTriggered,
    ambiguityResolved,
  };
}
