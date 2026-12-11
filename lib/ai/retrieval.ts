import { createHash } from "node:crypto";
import type { AuthorizedCandidateRecord } from "@/lib/ai/guards";

/**
 * Multilingual (English + Urdu + Roman Urdu) hotel lost-and-found synonym map
 * used for Stage 3 candidate normalization and semantic-lexical retrieval.
 */
const SYNONYM_GROUPS: string[][] = [
  ["charger", "plug", "adapter", "adaptor", "cable", "cord", "brick", "power", "usb", "usbc", "typec", "charging", "charjer", "cherger", "چارجر"],
  ["phone", "mobile", "smartphone", "cellphone", "handset", "iphone", "samsung", "galaxy", "pixel", "xiaomi", "oppo", "vivo", "موبائل", "فون"],
  ["lobby", "reception", "frontdesk", "entrance", "foyer", "lounge", "counter", "desk", "recepson", "resaption"],
  ["tape", "strip", "band", "sticker", "wrap", "wrapped", "mark", "marking", "label", "tag"],
  ["wallet", "purse", "billfold", "bifold", "cardholder", "batwa", "walet", "بٹوہ"],
  ["watch", "wristwatch", "timepiece", "smartwatch", "ghari", "ghadi", "گھڑی"],
  ["glasses", "spectacles", "eyeglasses", "sunglasses", "shades", "specs", "chashma", "ainak", "عینک", "چشمہ"],
  ["keys", "key", "keychain", "keyring", "fob", "chabi", "chabian", "چابی"],
  ["jacket", "coat", "parka", "hoodie", "sweater", "windbreaker", "raincoat", "jackets"],
  ["umbrella", "parasol", "chatri", "chhatri", "چھتری"],
  ["laptop", "notebook", "macbook", "chromebook", "computer", "pc"],
  ["bag", "backpack", "handbag", "tote", "pouch", "satchel", "duffel", "basta", "بیگ"],
  ["passport", "traveldoc", "document", "id", "پاسپورٹ"],
  ["card", "debit", "credit", "atm", "visa", "mastercard"],
  ["black", "dark", "charcoal", "ebony", "kala", "kaala", "siyah", "کالا", "سیاہ"],
  ["white", "ivory", "cream", "pale", "safed", "sufaid", "chitta", "سفید"],
  ["blue", "navy", "cobalt", "azure", "indigo", "neela", "nila", "نیلا"],
  ["brown", "tan", "camel", "chestnut", "chocolate", "bhoora", "bhura", "بھورا"],
  ["red", "crimson", "maroon", "burgundy", "laal", "lal", "surkh", "لال", "سرخ"],
  ["silver", "metallic", "steel", "chrome", "grey", "gray", "chandi"],
  ["gold", "golden", "brass", "sunehri", "sona"],
  ["leather", "fauxleather", "suede", "chamra"],
  ["plastic", "silicone", "rubber", "bumper"],
  ["metal", "steel", "aluminum", "aluminium", "stainless"],
  ["scuff", "scuffed", "scratch", "scratched", "dent", "dented", "crack", "cracked", "worn", "mark"],
  ["pool", "poolside", "swimming", "patio", "terrace"],
  ["restaurant", "dining", "cafe", "breakfast", "buffet"],
];

const TOKEN_TO_CANONICAL = new Map<string, string>();
for (const group of SYNONYM_GROUPS) {
  const canonical = group[0];
  for (const term of group) {
    TOKEN_TO_CANONICAL.set(term, canonical);
  }
}

const LEXICAL_STOPWORDS = new Set([
  "a", "an", "the", "in", "on", "at", "by", "to", "of", "for", "with", "near", "my", "i",
  "it", "is", "was", "were", "have", "has", "had", "left", "lost", "found", "somewhere",
  "hotel", "yesterday", "today", "morning", "evening", "night", "item", "thing", "please",
  "mera", "meri", "mere", "mein", "par", "pe", "ke", "ka", "ki", "ko", "se", "hai", "tha",
  "thi", "gaya", "gayi", "mil", "kho", "chhoot", "rehgaya", "paas",
]);

export function normalizeForMatching(text: string): string {
  return text
    .toLowerCase()
    .replace(/usb[\s-]?c/g, "usbc")
    .replace(/type[\s-]?c/g, "typec")
    .replace(/front[\s-]?desk/g, "frontdesk")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function rawTokens(text: string): string[] {
  return normalizeForMatching(text)
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !LEXICAL_STOPWORDS.has(token));
}

export function canonicalTokens(text: string): Set<string> {
  const result = new Set<string>();
  for (const token of rawTokens(text)) {
    result.add(token);
    const mapped = TOKEN_TO_CANONICAL.get(token);
    if (mapped) result.add(mapped);
  }
  return result;
}

function charTrigrams(text: string): Set<string> {
  const cleaned = normalizeForMatching(text).replace(/\s+/g, " ");
  const grams = new Set<string>();
  if (cleaned.length < 3) {
    if (cleaned) grams.add(cleaned);
    return grams;
  }
  for (let i = 0; i <= cleaned.length - 3; i++) {
    grams.add(cleaned.slice(i, i + 3));
  }
  return grams;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function buildFoundItemEmbeddingText(item: {
  category: string;
  description: string;
  locationName: string;
  brand?: string | null;
  model?: string | null;
  color?: string | null;
  material?: string | null;
  distinguishingFeatures?: string | null;
}) {
  return [
    `Category: ${item.category}`,
    `Description: ${item.description}`,
    item.brand ? `Brand: ${item.brand}` : null,
    item.model ? `Model: ${item.model}` : null,
    item.color ? `Color: ${item.color}` : null,
    item.material ? `Material: ${item.material}` : null,
    item.distinguishingFeatures ? `Distinguishing features: ${item.distinguishingFeatures}` : null,
    `Found location: ${item.locationName}`,
  ]
    .filter(Boolean)
    .join(". ");
}

export function hashEmbeddingText(text: string) {
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}

export interface RetrievalReportInput {
  category: string;
  description: string;
  location: string;
  lostOn: string;
  brand?: string | null;
  model?: string | null;
  color?: string | null;
  material?: string | null;
  distinguishingFeatures?: string | null;
  clarifications?: Array<{ question: string; answer: string | null }>;
}

export interface RawFoundItemCandidate {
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
  embedding?: number[] | null;
}

export function buildReportQueryText(report: RetrievalReportInput): string {
  const clarificationText = (report.clarifications ?? [])
    .filter((c) => c.answer)
    .map((c) => `Clarification (${c.question}): ${c.answer}`)
    .join(". ");

  return [
    `Category: ${report.category}`,
    `Lost description: ${report.description}`,
    report.brand ? `Brand: ${report.brand}` : null,
    report.model ? `Model: ${report.model}` : null,
    report.color ? `Color: ${report.color}` : null,
    report.material ? `Material: ${report.material}` : null,
    report.distinguishingFeatures ? `Distinguishing features: ${report.distinguishingFeatures}` : null,
    `Last seen location: ${report.location}`,
    clarificationText || null,
  ]
    .filter(Boolean)
    .join(". ");
}

const RELATED_CATEGORIES: Record<string, string[]> = {
  Phone: ["Electronics"],
  Laptop: ["Electronics"],
  Electronics: ["Phone", "Laptop", "Accessories"],
  Accessories: ["Electronics", "Wallet", "Clothing"],
  Wallet: ["Accessories", "Documents"],
  Documents: ["Passport", "Wallet"],
  Passport: ["Documents"],
  "Bank card": ["Wallet", "Documents"],
};

function categoryScore(reportCategory: string, itemCategory: string): number {
  if (reportCategory === itemCategory) return 1.0;
  if (RELATED_CATEGORIES[reportCategory]?.includes(itemCategory)) return 0.55;
  if (reportCategory === "Other" || itemCategory === "Other") return 0.35;
  return 0.0;
}

function datePlausibilityScore(lostOn: string, foundAt: string): number {
  const lostDate = new Date(`${lostOn}T00:00:00Z`).getTime();
  const foundDate = new Date(`${foundAt.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(lostDate) || Number.isNaN(foundDate)) return 0.5;
  const diffDays = (foundDate - lostDate) / 86_400_000;
  if (diffDays >= -1 && diffDays <= 3) return 1.0;
  if (diffDays >= -3 && diffDays <= 14) return 0.7;
  if (diffDays < -5) return 0.1; // Found well before guest says they lost it.
  return 0.4;
}

/**
 * Pure exact-keyword baseline score (0-100) for objective comparison against
 * Level 3 AI semantic matching in Phase 12 Evaluation.
 */
export function computeKeywordBaselineScore(report: RetrievalReportInput, item: RawFoundItemCandidate): number {
  const reportText = [
    report.description,
    report.brand,
    report.model,
    report.color,
    report.material,
    report.distinguishingFeatures,
    report.location,
    ...(report.clarifications ?? []).map((c) => c.answer ?? ""),
  ]
    .filter(Boolean)
    .join(" ");

  const itemText = [
    item.description,
    item.brand,
    item.model,
    item.color,
    item.material,
    item.distinguishingFeatures,
    item.locationName,
  ]
    .filter(Boolean)
    .join(" ");

  const rSet = new Set(rawTokens(reportText));
  const iSet = new Set(rawTokens(itemText));
  const overlap = jaccard(rSet, iSet);
  const catBoost = report.category === item.category ? 0.25 : 0;
  return Math.round(Math.min(100, (overlap * 0.75 + catBoost) * 100));
}

export function retrieveTopCandidates(
  report: RetrievalReportInput,
  allItems: RawFoundItemCandidate[],
  queryEmbedding: number[] | null,
  topK = 12,
): AuthorizedCandidateRecord[] {
  const reportCombinedText = [
    report.description,
    report.brand,
    report.model,
    report.color,
    report.material,
    report.distinguishingFeatures,
    report.location,
    ...(report.clarifications ?? []).map((c) => c.answer ?? ""),
  ]
    .filter(Boolean)
    .join(" ");

  const reportCanon = canonicalTokens(reportCombinedText);
  const reportLocationCanon = canonicalTokens(report.location);
  const reportGrams = charTrigrams(reportCombinedText);

  const scored: AuthorizedCandidateRecord[] = allItems.map((item) => {
    const itemText = [
      item.description,
      item.brand,
      item.model,
      item.color,
      item.material,
      item.distinguishingFeatures,
      item.locationName,
    ]
      .filter(Boolean)
      .join(" ");

    const itemCanon = canonicalTokens(itemText);
    const itemLocationCanon = canonicalTokens(item.locationName);
    const itemGrams = charTrigrams(itemText);

    const synonymOverlap = jaccard(reportCanon, itemCanon);
    const fuzzyOverlap = jaccard(reportGrams, itemGrams);
    const locOverlap = jaccard(reportLocationCanon, itemLocationCanon);
    const catAffinity = categoryScore(report.category, item.category);
    const dateAffinity = datePlausibilityScore(report.lostOn, item.foundAt);

    let embeddingSim: number | null = null;
    if (queryEmbedding && item.embedding && item.embedding.length === queryEmbedding.length) {
      embeddingSim = Math.max(0, Math.min(1, cosineSimilarity(queryEmbedding, item.embedding)));
    }

    const semanticScore =
      embeddingSim !== null
        ? embeddingSim * 0.45 + synonymOverlap * 0.25 + fuzzyOverlap * 0.1 + catAffinity * 0.12 + locOverlap * 0.04 + dateAffinity * 0.04
        : synonymOverlap * 0.45 + fuzzyOverlap * 0.18 + catAffinity * 0.22 + locOverlap * 0.08 + dateAffinity * 0.07;

    return {
      id: item.id,
      category: item.category,
      description: item.description,
      location: item.location,
      locationName: item.locationName,
      foundAt: item.foundAt,
      shelf: item.shelf,
      highValue: item.highValue,
      sensitive: item.sensitive,
      brand: item.brand,
      model: item.model,
      color: item.color,
      material: item.material,
      distinguishingFeatures: item.distinguishingFeatures,
      lexicalBaselineScore: computeKeywordBaselineScore(report, item),
      embeddingSimilarity: embeddingSim !== null ? Number(embeddingSim.toFixed(4)) : null,
      hybridRetrievalScore: Math.round(Math.min(100, semanticScore * 100)),
    };
  });

  return scored
    .sort((a, b) => b.hybridRetrievalScore - a.hybridRetrievalScore)
    .slice(0, topK);
}
