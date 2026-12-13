import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { database } from "@/lib/database";
import { guestAuth, isGuestAuthConfigured } from "@/lib/guest-auth";
import type { PreferredLanguage } from "@/lib/staff-roles";

export interface GuestSession {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  phone: string | null;
  preferredLanguage: PreferredLanguage;
  bedPreference: "king" | "twin" | "suite" | "no_preference" | null;
  floorPreference: "high" | "mid" | "low" | "no_preference" | null;
  quietRoomPreferred: boolean;
  accessibilityNotes: string | null;
  aiDailyLimit: number;
}

export const getGuest = cache(async (): Promise<GuestSession | null> => {
  if (!isGuestAuthConfigured()) return null;
  try {
    const session = await guestAuth().api.getSession({ headers: await headers() });
    if (!session?.user) return null;

    const { rows: [profile] } = await database().query<{
      phone: string | null;
      preferred_language: string | null;
      bed_preference: GuestSession["bedPreference"];
      floor_preference: GuestSession["floorPreference"];
      quiet_room_preferred: boolean | null;
      accessibility_notes: string | null;
      ai_daily_limit: number | null;
    }>(
      `SELECT phone, preferred_language, bed_preference, floor_preference,
              quiet_room_preferred, accessibility_notes, ai_daily_limit
       FROM guest_profiles
       WHERE guest_user_id = $1`,
      [session.user.id],
    );

    const lang = profile?.preferred_language;
    const preferredLanguage: PreferredLanguage =
      lang === "ur" || lang === "ur-Latn" ? lang : "en";

    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      emailVerified: Boolean(session.user.emailVerified),
      phone: profile?.phone ?? null,
      preferredLanguage,
      bedPreference: profile?.bed_preference ?? null,
      floorPreference: profile?.floor_preference ?? null,
      quietRoomPreferred: Boolean(profile?.quiet_room_preferred),
      accessibilityNotes: profile?.accessibility_notes ?? null,
      aiDailyLimit: profile?.ai_daily_limit ?? 25,
    };
  } catch {
    return null;
  }
});

export async function requireGuest() {
  const guest = await getGuest();
  if (!guest) redirect("/guest/login");
  return guest;
}
