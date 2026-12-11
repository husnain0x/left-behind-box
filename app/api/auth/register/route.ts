import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { hashPassword } from "better-auth/crypto";
import { staffAuth } from "@/lib/auth";
import { transaction } from "@/lib/claims";
import { hasDatabaseCode } from "@/lib/database";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { firstZodError, registerSchema } from "@/lib/validators";
import { seedWorkspaceDemoData } from "@/lib/workspace-seed";

export async function POST(request: Request) {
  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`register:${ip}`, 10, 3600);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts from this connection. Please try again later." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstZodError(parsed.error),
        fieldErrors: Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0] ?? "form"), issue.message]),
        ),
      },
      { status: 400 },
    );
  }

  const { name, email, password } = parsed.data;
  const userId = randomUUID();
  const workspaceId = `user:${userId}`;

  try {
    const passwordHash = await hashPassword(password);
    await transaction(async (client) => {
      const existing = await client.query("SELECT 1 FROM staff_users WHERE lower(email) = lower($1)", [email]);
      if (existing.rowCount) {
        const dup = new Error("DUPLICATE_EMAIL");
        dup.name = "DuplicateEmailError";
        throw dup;
      }

      // Security invariant: public registration ALWAYS creates an isolated sandbox workspace
      // and NEVER assigns privileged hotel-main staff roles.
      await client.query(
        `INSERT INTO staff_users (id, name, email, role, workspace_id, "emailVerified")
         VALUES ($1, $2, $3, 'sandbox', $4, false)`,
        [userId, name, email, workspaceId],
      );
      await client.query(
        `INSERT INTO staff_accounts (id, "accountId", "providerId", "userId", password)
         VALUES ($1, $2, 'credential', $2, $3)`,
        [randomUUID(), userId, passwordHash],
      );

      await seedWorkspaceDemoData(client, workspaceId, userId);
    });
  } catch (error) {
    if ((error instanceof Error && error.name === "DuplicateEmailError") || hasDatabaseCode(error, "23505")) {
      return NextResponse.json(
        { error: "An account with this email already exists. Try signing in instead." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Account registration couldn’t be completed right now. Please try again." },
      { status: 503 },
    );
  }

  // Sign the newly created user in via Better Auth so they receive a standard persistent session cookie.
  try {
    const signInUrl = new URL("/api/auth/sign-in/email", request.url);
    const signInRequest = new Request(signInUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: new URL(request.url).origin,
      },
      body: JSON.stringify({ email, password, rememberMe: true }),
    });
    const authResponse = await staffAuth().handler(signInRequest);
    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const cookie of authResponse.headers.getSetCookie()) {
      headers.append("Set-Cookie", cookie);
    }
    return NextResponse.json(
      {
        user: { id: userId, name, email, role: "sandbox", workspaceId },
        signedIn: authResponse.ok,
      },
      { status: 201, headers },
    );
  } catch {
    return NextResponse.json(
      { user: { id: userId, name, email, role: "sandbox", workspaceId }, signedIn: false },
      { status: 201 },
    );
  }
}
