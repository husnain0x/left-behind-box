import { staffAuth } from "@/lib/auth";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`login:${ip}`, 20, 900);
  if (!rate.allowed) {
    return new Response(null, { status: 429, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const response = await staffAuth().handler(request);
    if (!response.ok) return new Response(null, { status: response.status, headers: { "Cache-Control": "no-store" } });

    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const cookie of response.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
    return new Response(null, { status: 204, headers });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
