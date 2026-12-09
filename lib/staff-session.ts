import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { staffAuth } from "@/lib/auth";
import { isStaffRole } from "@/lib/staff-roles";

export const getStaff = cache(async () => {
  try {
    const session = await staffAuth().api.getSession({ headers: await headers() });
    if (!session || !isStaffRole(session.user.role)) return null;
    return { id: session.user.id, name: session.user.name, role: session.user.role };
  } catch {
    return null;
  }
});

export async function requireStaff() {
  const staff = await getStaff();
  if (!staff) redirect("/login");
  return staff;
}
