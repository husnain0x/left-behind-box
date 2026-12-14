/**
 * Pure integer minor-unit monetary utilities for Élaris Hotels.
 * All financial arithmetic uses integer minor units (e.g. PKR paisas where 100 = PKR 1)
 * and BigInt for basis-point/percentage calculations — zero floating-point drift.
 */

export type SupportedCurrency = "PKR" | "USD" | "GBP" | "EUR";

export function applyBpsMinor(amountMinor: number, bps: number): number {
  const amt = BigInt(Math.round(amountMinor));
  const rate = BigInt(Math.round(bps));
  const half = amt >= BigInt(0) ? BigInt(5000) : BigInt(-5000);
  return Number((amt * rate + half) / BigInt(10000));
}

export function percentOfMinor(amountMinor: number, percent: number): number {
  const amt = BigInt(Math.round(amountMinor));
  const pct = BigInt(Math.round(percent));
  return Number((amt * pct + BigInt(50)) / BigInt(100));
}

export function formatMoney(amountMinor: number, currency: string = "PKR"): string {
  const negative = amountMinor < 0;
  const absMinor = Math.abs(Math.round(amountMinor));
  const major = Math.floor(absMinor / 100);
  const minor = absMinor % 100;
  const majorFormatted = major.toLocaleString("en-US");
  const decimals = minor > 0 ? `.${String(minor).padStart(2, "0")}` : "";

  const prefix =
    currency === "USD"
      ? "$"
      : currency === "GBP"
        ? "£"
        : currency === "EUR"
          ? "€"
          : `${currency} `;

  return `${negative ? "-" : ""}${prefix}${majorFormatted}${decimals}`;
}

export function formatCompactMoney(amountMinor: number, currency: string = "PKR"): string {
  const major = Math.round(Math.abs(amountMinor) / 100);
  if (currency === "PKR") {
    if (major >= 1000) {
      const k = Math.round(major / 100) / 10;
      return `${Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1)}k`;
    }
    return `${major}`;
  }
  const sym = currency === "USD" ? "$" : currency === "GBP" ? "£" : "€";
  return `${sym}${major.toLocaleString("en-US")}`;
}
