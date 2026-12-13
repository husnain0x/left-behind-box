import { NextResponse } from "next/server";
import { getGuest } from "@/lib/guest-session";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { aiReservationRequestSchema } from "@/lib/reservation-validators";
import { runAiReservationPipeline } from "@/lib/reservations/ai-engine";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(request: Request) {
  const ip = clientIpFromHeaders(request.headers);
  const guest = await getGuest();

  const burst = await checkRateLimit(`ai-res:${guest?.id ?? ip}`, 15, 300);
  if (!burst.allowed) {
    return NextResponse.json(
      { error: "Too many AI requests in a short period. Please wait a moment or use direct date search." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = aiReservationRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const outcome = await runAiReservationPipeline({
      prompt: parsed.data.prompt,
      sessionId: parsed.data.sessionId ?? null,
      guestUserId: guest?.id ?? null,
      actorKey: guest ? `guest:${guest.id}` : `ip:${ip}`,
      dailyLimit: guest?.aiDailyLimit ?? 15,
      overrides: {
        checkInDate: parsed.data.checkInDate ?? null,
        checkOutDate: parsed.data.checkOutDate ?? null,
        adults: parsed.data.adults ?? null,
        children: parsed.data.children ?? null,
      },
    });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json(outcome.result, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { error: "The AI Reservation Assistant could not respond right now. Please use direct date availability search." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
