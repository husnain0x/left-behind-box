"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { staffAuth } from "@/lib/auth";
import { requireStaff } from "@/lib/staff-session";

export async function signOutStaff() {
  await requireStaff();
  await staffAuth().api.signOut({ headers: await headers() });
  redirect("/login");
}
