import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { staffAuth } from "@/lib/auth";
import { database } from "@/lib/database";
import {
  isStaffRole,
  preferredLanguages,
  type PreferredLanguage,
  type StaffRole,
} from "@/lib/staff-roles";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  workspaceId: string;
  preferredLanguage: PreferredLanguage;
  aiDailyLimit: number;
}

export const getStaff = cache(async (): Promise<AuthenticatedUser | null> => {
  try {
    const session = await staffAuth().api.getSession({ headers: await headers() });
    if (!session || !isStaffRole(session.user.role)) return null;

    const { rows: [profile] } = await database().query<{
      name: string;
      email: string;
      role: string;
      workspace_id: string;
      preferred_language: string;
      ai_daily_limit: number;
    }>(
      `SELECT name, email, role, workspace_id, preferred_language, ai_daily_limit
       FROM staff_users WHERE id = $1`,
      [session.user.id],
    );

    if (!profile || !isStaffRole(profile.role)) return null;
    const preferredLanguage = preferredLanguages.includes(profile.preferred_language as PreferredLanguage)
      ? (profile.preferred_language as PreferredLanguage)
      : "en";

    return {
      id: session.user.id,
      name: profile.name,
      email: profile.email,
      role: profile.role,
      workspaceId: profile.workspace_id || (profile.role === "sandbox" ? `user:${session.user.id}` : "hotel-main"),
      preferredLanguage,
      aiDailyLimit: profile.ai_daily_limit || Number(process.env.AI_DAILY_LIMIT || 25),
    };
  } catch {
    return null;
  }
});

export async function requireStaff(): Promise<AuthenticatedUser> {
  const staff = await getStaff();
  if (!staff) redirect("/login");
  return staff;
}
