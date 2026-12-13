import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StaffReservationsClient } from "@/components/staff-reservations-client";
import { database } from "@/lib/database";
import { listOperationalRooms, listReservationsForStaff } from "@/lib/reservations/engine";
import { requireStaff } from "@/lib/staff-session";

export const metadata: Metadata = {
  title: "Hotel Reservations & Room Operations",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function StaffReservationsPage() {
  const staff = await requireStaff();
  if (staff.role !== "front_desk" && staff.role !== "manager") forbidden();

  const [reservations, rooms, blocksRes] = await Promise.all([
    listReservationsForStaff(),
    listOperationalRooms(),
    database().query<{ id: string; room_id: string; start_date: string; end_date: string; reason: string }>(
      `SELECT id, room_id, to_char(start_date, 'YYYY-MM-DD') AS start_date,
              to_char(end_date, 'YYYY-MM-DD') AS end_date, reason
       FROM room_blocks
       WHERE end_date >= (now() AT TIME ZONE hotel_time_zone())::date
       ORDER BY start_date ASC`,
    ),
  ]);

  return (
    <main className="shell page">
      <Link href="/dashboard" className="back-link">
        <ArrowLeft aria-hidden="true" size={17} /> Dashboard
      </Link>
      <div className="form-intro">
        <h1>Élaris Reservations &amp; Room Operations</h1>
        <p>
          Confirm arrivals, record actual check-in and checkout (automatically syncing verified guest stays into
          Left-Behind Box), and manage room operational availability.
        </p>
      </div>
      <StaffReservationsClient
        initialReservations={reservations}
        initialRooms={rooms}
        initialBlocks={blocksRes.rows.map((b) => ({
          id: b.id,
          roomId: b.room_id,
          startDate: b.start_date,
          endDate: b.end_date,
          reason: b.reason,
        }))}
        isManager={staff.role === "manager"}
      />
    </main>
  );
}
