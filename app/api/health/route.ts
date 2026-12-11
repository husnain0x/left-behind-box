import { NextResponse } from "next/server";
import { database } from "@/lib/database";
import { getAiProviderConfig } from "@/lib/ai/provider";

export const dynamic = "force-dynamic";

export async function GET() {
  let dbConnected = false;
  try {
    await database().query("SELECT 1");
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  const ai = getAiProviderConfig();
  return NextResponse.json(
    {
      ok: dbConnected,
      database: dbConnected ? "connected" : "unavailable",
      ai: {
        configured: ai.configured,
        provider: ai.configured ? ai.provider : "none",
        model: ai.configured ? ai.model : null,
      },
      timestamp: new Date().toISOString(),
    },
    { status: dbConnected ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
