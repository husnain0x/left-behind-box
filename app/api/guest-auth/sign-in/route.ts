import { NextResponse } from "next/server";
import { guestAuth, isGuestAuthConfigured } from "@/lib/guest-auth";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { guestLoginSchema } from "@/lib/reservation-validators";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isGuestAuthConfigured()) {
    return NextResponse.json({ error: "Guest authentication is not configured." }, { status: 503 });
  }

  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`guest-login:${ip}`, 20, 900);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many sign-in attempts. Please wait a few minutes." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = guestLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const signInResponse = await guestAuth().api.signInEmail({
      body: {
        email: parsed.data.email,
        password: parsed.data.password,
        rememberMe: parsed.data.rememberMe,
      },
      headers: request.headers,
      asResponse: true,
    });

    if (!signInResponse.ok) {
      return NextResponse.json(
        { error: "Invalid email address or password." },
        { status: signInResponse.status === 429 ? 429 : 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const cookie of signInResponse.headers.getSetCookie()) {
      headers.append("Set-Cookie", cookie);
    }
    return NextResponse.json({ ok: true }, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "Sign-in service temporarily unavailable." }, { status: 503 });
  }
}
