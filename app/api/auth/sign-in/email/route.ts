import { staffAuth } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const response = await staffAuth().handler(request);
    if (!response.ok) return new Response(null, { status: response.status });

    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const cookie of response.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
    return new Response(null, { status: 204, headers });
  } catch {
    return new Response(null, { status: 503 });
  }
}
