import { NextResponse } from "next/server";
import { guestAuth, isGuestAuthConfigured } from "@/lib/guest-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isGuestAuthConfigured()) {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  const headers = new Headers({ "Cache-Control": "no-store" });
  try {
    const response = await guestAuth().api.signOut({
      headers: request.headers,
      asResponse: true,
    });
    for (const cookie of response.headers.getSetCookie()) {
      headers.append("Set-Cookie", cookie);
    }
  } catch {
    // Safe fallback
  }

  return NextResponse.json({ ok: true }, { status: 200, headers });
}
