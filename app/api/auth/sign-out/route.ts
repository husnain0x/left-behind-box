import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { staffAuth } from "@/lib/auth";

export async function POST() {
  try {
    await staffAuth().api.signOut({ headers: await headers() });
    return NextResponse.json({ ok: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not sign out." }, { status: 500 });
  }
}
