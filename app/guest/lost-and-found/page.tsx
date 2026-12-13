import type { Metadata } from "next";
import { GuestLostFoundClient } from "@/components/elaris/guest-lost-found-client";
import { GuestPortalNav } from "@/components/elaris/guest-portal-shell";
import { database } from "@/lib/database";
import { requireGuest } from "@/lib/guest-session";
import { getHotelTodayIso } from "@/lib/reservations/engine";

export const metadata: Metadata = {
  title: "Lost & Found Guest Care",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuestLostFoundPage() {
  const guest = await requireGuest();
  const [todayIso, reportsRes, staysRes] = await Promise.all([
    getHotelTodayIso().catch(() => new Date().toISOString().slice(0, 10)),
    database().query<{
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
       ORDER BY r.submitted_at DESC`,
      [guest.id, guest.email],
    ),
    database().query<{ id: string; room_label: string; check_in: string; checkout: string }>(
      `SELECT s.id, COALESCE(rm.label, s.room_id) AS room_label,
              to_char(s.check_in, 'YYYY-MM-DD') AS check_in,
              to_char(s.checkout, 'YYYY-MM-DD') AS checkout
       FROM guest_stays s
       LEFT JOIN rooms rm ON rm.id = s.room_id
       WHERE s.workspace_id = 'hotel-main'
         AND (s.guest_user_id = $1 OR lower(s.guest_email) = lower($2))
       ORDER BY s.check_in DESC`,
      [guest.id, guest.email],
    ),
  ]);

  return (
    <div className="pb-20">
      <GuestPortalNav guestName={guest.name} guestEmail={guest.email} />
      <div className="elaris-container pt-10">
        <GuestLostFoundClient
          todayIso={todayIso}
          verifiedStays={staysRes.rows.map((s) => ({
            id: s.id,
            roomLabel: s.room_label,
            checkIn: s.check_in,
            checkout: s.checkout,
          }))}
          initialReports={reportsRes.rows.map((r) => ({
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
          }))}
        />
      </div>
    </div>
  );
}
