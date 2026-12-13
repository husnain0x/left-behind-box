import { NextResponse } from "next/server";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { contactInquirySchema } from "@/lib/reservation-validators";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`contact:${ip}`, 8, 900);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many inquiries sent recently. Please try again later." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = contactInquirySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  return NextResponse.json(
    {
      ok: true,
      message: "Thank you for reaching out to Élaris Concierge. Your inquiry has been received for demonstration review.",
    },
    { status: 201 },
  );
}
