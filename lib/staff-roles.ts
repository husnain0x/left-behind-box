export const staffRoles = ["housekeeping", "front_desk", "manager"] as const;
export type StaffRole = (typeof staffRoles)[number];

export const staffRoleLabels: Record<StaffRole, string> = {
  housekeeping: "Housekeeping",
  front_desk: "Front desk",
  manager: "Manager",
};

export function isStaffRole(role: unknown): role is StaffRole {
  return staffRoles.some((staffRole) => staffRole === role);
}

export function canManageStays(role: StaffRole) {
  return role === "front_desk" || role === "manager";
}

export function canImportPartOne(role: StaffRole) {
  return role === "manager";
}

export function canManageCustody(role: StaffRole) {
  return role === "manager";
}
