export const categories = [
  "Electronics",
  "Clothing",
  "Accessories",
  "Keys",
  "Documents",
  "Passport",
  "Bank card",
  "Wallet",
  "Phone",
  "Laptop",
  "Personal care",
  "Other",
] as const;

export type Category = (typeof categories)[number];

export interface Room {
  id: string;
  label: string;
}

export interface Stay {
  id: string;
  room: string;
  guest: string;
  checkIn: string;
  checkout: string;
}

export interface GuestStay extends Stay {
  email: string;
}

export type NewGuestStay = Omit<GuestStay, "id">;

export interface ItemMetadataFields {
  brand?: string | null;
  model?: string | null;
  color?: string | null;
  material?: string | null;
  distinguishingFeatures?: string | null;
}

export interface NewFoundItem extends ItemMetadataFields {
  category: Category;
  description: string;
  foundAt: string;
  location: string;
  shelf: string;
  stayId: string | null;
}

export interface FoundItem extends NewFoundItem {
  id: string;
}

export interface RegisterItem extends FoundItem {
  locationName: string;
  stay: Pick<Stay, "guest" | "checkIn" | "checkout"> | null;
  legacyId: string | null;
  hasPhoto: boolean;
  highValue: boolean;
  sensitive: boolean;
  archivedAt: Date | null;
  foundInstant: Date;
  holdUntil: Date;
  custodyEndedAt: Date | null;
  donatedAt: Date | null;
  asOf: Date;
  activeClaim: boolean;
  pickupDeadline: Date | null;
  custodyMethod: "pickup" | "shipment" | null;
}

export function isHotelDateTime(value: unknown): value is string {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  const date = new Date(`${value}Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 16) === value;
}

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "UTC",
});

export function formatDate(dateTime: string) {
  return dateFormatter.format(new Date(`${dateTime}Z`));
}

export function formatTime(dateTime: string) {
  return timeFormatter.format(new Date(`${dateTime}Z`));
}
