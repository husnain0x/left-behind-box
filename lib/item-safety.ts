export function requiresSecureStorage(category: string) {
  return category === "Passport" || category === "Bank card";
}

export function allowsItemPhoto(category: string) {
  return !requiresSecureStorage(category) && category !== "Wallet";
}

export function isUnlockable(category: string) {
  return category === "Phone" || category === "Laptop";
}

// Keep in sync with item_release_state in migration 013.
export function requiresManagerApproval(category: string, sensitive: boolean, highValue: boolean) {
  return sensitive || highValue || requiresSecureStorage(category) || isUnlockable(category);
}

export const secureStoragePattern = /^(?:SAFE|LOCKER)-[A-Z0-9]+(?:-[A-Z0-9]+){0,4}$/i;

export function mentionsWalletContents(text: string) {
  return /\b(?:inside|contents?|cash|coins?|bills?|banknotes?|cards?|receipts?|identification|license)\b/i.test(text);
}

// Reject likely credentials and identifying numbers. Forms also explain what belongs in a description.
export function hasPrivateIdentifiers(text: string) {
  return /\b(?:password|passcode|security code|cvv|cvc|card number|passport number|document number|account number)\b/i.test(text) ||
    /\bpin\s*(?:is\b|[:=]|\d)/i.test(text) ||
    /\b\d(?:[ -]?\d){7,}\b/.test(text) ||
    /\b[A-Z]{1,3}[- ]?\d{6,9}\b/i.test(text);
}

export const privateDetailsHint = "Leave out PINs, passwords, and document or card numbers.";
