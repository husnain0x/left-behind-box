export const staffRoles = ["housekeeping", "front_desk", "manager", "sandbox"] as const;
export type StaffRole = (typeof staffRoles)[number];

export const staffRoleLabels: Record<StaffRole, string> = {
  housekeeping: "Housekeeping",
  front_desk: "Front desk",
  manager: "Manager",
  sandbox: "Evaluator workspace",
};

export const preferredLanguages = ["en", "ur", "ur-Latn"] as const;
export type PreferredLanguage = (typeof preferredLanguages)[number];

export const preferredLanguageLabels: Record<PreferredLanguage, string> = {
  en: "English",
  ur: "Urdu (اردو)",
  "ur-Latn": "Roman Urdu",
};

export function isStaffRole(role: unknown): role is StaffRole {
  return staffRoles.some((staffRole) => staffRole === role);
}

export function isHotelStaff(role: StaffRole) {
  return role === "housekeeping" || role === "front_desk" || role === "manager";
}

export function canManageStays(role: StaffRole) {
  return role === "front_desk" || role === "manager" || role === "sandbox";
}

export function canUseAiMatching(role: StaffRole) {
  return role === "front_desk" || role === "manager" || role === "sandbox";
}

export function canEditItems(role: StaffRole) {
  return role === "front_desk" || role === "manager" || role === "sandbox";
}

export function canArchiveOrDeleteItems(role: StaffRole) {
  return role === "manager" || role === "sandbox";
}

export function canImportPartOne(role: StaffRole) {
  return role === "manager";
}

export function canManageCustody(role: StaffRole) {
  return role === "manager";
}
