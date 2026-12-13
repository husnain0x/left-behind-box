import type { Metadata } from "next";
import { GuestBookingsClient } from "@/components/elaris/guest-bookings-client";
import { GuestPortalNav } from "@/components/elaris/guest-portal-shell";
import { requireGuest } from "@/lib/guest-session";
import { getHotelTodayIso, listReservationsForGuest } from "@/lib/reservations/engine";

export const metadata: Metadata = {
  title: "My Bookings & Stay History",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuestBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [guest, params, todayIso] = await Promise.all([
    requireGuest(),
    searchParams,
    getHotelTodayIso().catch(() => new Date().toISOString().slice(0, 10)),
  ]);
  const reservations = await listReservationsForGuest(guest.id);
  const initialTab = params.tab === "history" ? "history" : params.tab === "upcoming" ? "upcoming" : "all";

  return (
    <div className="pb-20">
      <GuestPortalNav guestName={guest.name} guestEmail={guest.email} />
      <div className="elaris-container pt-10">
        <GuestBookingsClient initialReservations={reservations} todayIso={todayIso} initialTab={initialTab} />
      </div>
    </div>
  );
}
