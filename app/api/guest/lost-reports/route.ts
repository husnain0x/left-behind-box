import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { runLostReportMatchingPipeline } from "@/lib/ai/pipeline";
import { database } from "@/lib/database";
import { getGuest } from "@/lib/guest-session";
import { hasPrivateIdentifiers, privateDetailsHint } from "@/lib/item-safety";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { firstZodError, lostReportInputSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET() {
  const guest = await getGuest();
  if (!guest) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  // Strict privacy: return ONLY the guest's own reports and neutral clarification questions — NEVER hotel inventory!
  const { rows } = await database().query<{
    id: string;
    category: string;
    lost_on: string;
    location: string;
    description: string;
    clarification_status: string;
    matched: boolean;
    submitted_at: Date;
    open_question: string | null;
    open_clarification_id: string | null;
  }>(
    `SELECT r.id, r.category, to_char(r.lost_on, 'YYYY-MM-DD') AS lost_on,
            r.location, r.description, r.clarification_status,
            (r.matched_item_id IS NOT NULL) AS matched,
            r.submitted_at,
            c.question AS open_question,
            c.id AS open_clarification_id
     FROM lost_reports r
     LEFT JOIN report_clarifications c ON c.report_id = r.id AND c.answered_at IS NULL
     WHERE r.workspace_id = 'hotel-main'
       AND r.archived_at IS NULL
       AND (r.guest_user_id = $1 OR lower(r.guest_email) = lower($2))
     ORDER BY r.submitted_at DESC
     LIMIT 40`,
    [guest.id, guest.email],
  );

  return NextResponse.json(
    {
      reports: rows.map((r) => ({
        id: r.id,
        category: r.category,
        lostOn: r.lost_on,
        location: r.location,
        description: r.description,
        clarificationStatus: r.clarification_status,
        statusLabel: r.matched
          ? "Potential match under staff review"
          : r.clarification_status === "requested"
            ? "Additional detail requested"
            : r.clarification_status === "answered"
              ? "Additional details received — reviewing"
              : "Open — searching custody register",
        submittedAt: r.submitted_at.toISOString(),
        openQuestion: r.open_question,
        openClarificationId: r.open_clarification_id,
      })),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const guest = await getGuest();
  if (!guest) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`guest-lost-report:${guest.id}:${ip}`, 10, 900);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many lost-item reports submitted recently." }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = lostReportInputSchema.safeParse({
    ...body,
    name: guest.name,
    email: guest.email,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  // Verify stayId belongs to this guest if supplied.
  let stayId: string | null = null;
  if (typeof body.stayId === "string" && body.stayId.trim()) {
    const stayCheck = await database().query<{ id: string }>(
      `SELECT id FROM guest_stays WHERE id = $1 AND guest_user_id = $2 LIMIT 1`,
      [body.stayId.trim(), guest.id],
    );
    if (stayCheck.rowCount) stayId = stayCheck.rows[0].id;
  }

  const rawToken = randomBytes(24).toString("base64url");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");

  const { rows: [inserted] } = await database().query<{ id: string }>(
    `INSERT INTO lost_reports (
       workspace_id, guest_user_id, stay_id, guest_name, guest_email,
       category, lost_on, location, description, brand, model, color, material,
       distinguishing_features, tracking_token_hash
     ) VALUES ('hotel-main', $1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, $11, $12, $13, $14)
     RETURNING id`,
    [
      guest.id,
      stayId,
      guest.name,
      guest.email,
      parsed.data.category,
      parsed.data.lostOn,
      parsed.data.location,
      parsed.data.description,
      parsed.data.brand ?? null,
      parsed.data.model ?? null,
      parsed.data.color ?? null,
      parsed.data.material ?? null,
      parsed.data.distinguishingFeatures ?? null,
      tokenHash,
    ],
  );

  await database()
    .query(
      `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
       VALUES ($1, 'lost_and_found', 'Lost-Item Report Received', $2, '/guest/lost-and-found')`,
      [
        guest.id,
        `Your ${parsed.data.category} report has been logged with Élaris Left-Behind Box. Our front-desk team will review matches and contact you securely.`,
      ],
    )
    .catch(() => {});

  return NextResponse.json(
    {
      id: inserted.id,
      statusPath: `/report/status#${rawToken}`,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const guest = await getGuest();
  if (!guest) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: { clarificationId?: string; answer?: string };
  try {
    body = (await request.json()) as { clarificationId?: string; answer?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const clarificationId = String(body.clarificationId ?? "").trim();
  const answer = String(body.answer ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(clarificationId) || answer.length < 3 || answer.length > 2000) {
    return NextResponse.json({ error: "Provide a clear answer (3–2000 characters)." }, { status: 400 });
  }
  if (hasPrivateIdentifiers(answer)) {
    return NextResponse.json({ error: privateDetailsHint }, { status: 400 });
  }

  const db = database();
  const { rows: [row] } = await db.query<{ id: string; report_id: string }>(
    `SELECT c.id, c.report_id
     FROM report_clarifications c
     JOIN lost_reports r ON r.id = c.report_id
     WHERE c.id = $1
       AND c.answered_at IS NULL
       AND r.workspace_id = 'hotel-main'
       AND (r.guest_user_id = $2 OR lower(r.guest_email) = lower($3))
     LIMIT 1`,
    [clarificationId, guest.id, guest.email],
  );
  if (!row) return NextResponse.json({ error: "Open verification question not found." }, { status: 404 });

  await db.query(
    `UPDATE report_clarifications SET answer = $2, answered_at = clock_timestamp() WHERE id = $1`,
    [row.id, answer],
  );
  await db.query(
    `UPDATE lost_reports SET clarification_status = 'answered', updated_at = now() WHERE id = $1`,
    [row.report_id],
  );

  // Trigger existing Left-Behind Box AI re-evaluation preserving prior history!
  const reeval = await runLostReportMatchingPipeline({
    reportId: row.report_id,
    workspaceId: "hotel-main",
    actor: { id: null, name: `${guest.name} (Guest Portal Reply)`, aiDailyLimit: 50 },
    triggerType: "clarification_reeval",
    forceRefresh: true,
  }).catch(() => null);

  if (reeval?.run?.id) {
    await db
      .query(`UPDATE report_clarifications SET reeval_run_id = $2 WHERE id = $1`, [row.id, reeval.run.id])
      .catch(() => {});
  }

  return NextResponse.json({ ok: true, message: "Thank you — your reply was received and sent for staff verification." }, { status: 200 });
}
