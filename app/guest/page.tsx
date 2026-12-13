import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Bell, CalendarCheck, History, ShieldCheck, Sparkles } from "lucide-react";
import { GuestPortalNav } from "@/components/elaris/guest-portal-shell";
import { database } from "@/lib/database";
import { requireGuest } from "@/lib/guest-session";
import { listReservationsForGuest } from "@/lib/reservations/engine";

export const metadata: Metadata = {
  title: "Guest Overview",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuestOverviewPage() {
  const guest = await requireGuest();
  const [reservations, notifRes, lostRes] = await Promise.all([
    listReservationsForGuest(guest.id),
    database().query<{ unread: number }>(
      `SELECT count(*)::int AS unread FROM guest_notifications WHERE guest_user_id = $1 AND read_at IS NULL`,
      [guest.id],
    ),
    database().query<{ open_cnt: number }>(
      `SELECT count(*)::int AS open_cnt FROM lost_reports
       WHERE workspace_id = 'hotel-main' AND archived_at IS NULL AND matched_item_id IS NULL
         AND (guest_user_id = $1 OR lower(guest_email) = lower($2))`,
      [guest.id, guest.email],
    ),
  ]);

  const upcoming = reservations.filter((r) => r.status === "confirmed" || r.status === "pending" || r.status === "checked_in");
  const history = reservations.filter((r) => r.status === "checked_out");
  const nextStay = upcoming[0] ?? null;
  const unread = notifRes.rows[0]?.unread ?? 0;
  const openLost = lostRes.rows[0]?.open_cnt ?? 0;

  return (
    <div className="pb-20">
      <GuestPortalNav guestName={guest.name} guestEmail={guest.email} unreadNotifications={unread} />

      <div className="elaris-container pt-10 space-y-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Upcoming & Active Stays", value: upcoming.length, href: "/guest/bookings", icon: CalendarCheck },
            { label: "Completed Stays", value: history.length, href: "/guest/bookings?tab=history", icon: History },
            { label: "Unread Notifications", value: unread, href: "/guest/notifications", icon: Bell },
            { label: "Open Lost-Item Reports", value: openLost, href: "/guest/lost-and-found", icon: ShieldCheck },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <Link key={stat.label} href={stat.href} className="elaris-card elaris-card-hover p-5 space-y-2 block">
                <div className="flex items-center justify-between text-[#C9A96E]">
                  <span className="text-xs uppercase tracking-[0.16em]">{stat.label}</span>
                  <Icon size={17} className="text-[#D4AF37]" />
                </div>
                <p className="elaris-serif text-4xl text-[#F8F4E9]">{stat.value}</p>
              </Link>
            );
          })}
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <section className="lg:col-span-7 elaris-card border-[#D4AF37]/30 p-7 space-y-4">
            <p className="elaris-eyebrow">Upcoming Stay</p>
            {nextStay ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="elaris-serif text-3xl text-[#F8F4E9]">{nextStay.roomTypeName}</h2>
                    <p className="text-sm text-[#C9A96E]">
                      {nextStay.roomLabel} · Floor {nextStay.floor} ({nextStay.wing}) · Ref {nextStay.bookingReference}
                    </p>
                  </div>
                  <span className="rounded bg-[#D4AF37]/15 border border-[#D4AF37]/45 px-3 py-1 text-xs uppercase tracking-[0.14em] text-[#E8CF91]">
                    {nextStay.status.replace("_", " ")}
                  </span>
                </div>
                <div className="grid sm:grid-cols-3 gap-3 text-xs pt-2">
                  <div className="rounded bg-[#0B0B0B] border border-white/10 p-3">
                    <span className="text-[#A89F8E] block">Check-in</span>
                    <strong className="text-sm text-[#F8F4E9]">{nextStay.checkInDate}</strong>
                  </div>
                  <div className="rounded bg-[#0B0B0B] border border-white/10 p-3">
                    <span className="text-[#A89F8E] block">Checkout</span>
                    <strong className="text-sm text-[#F8F4E9]">{nextStay.checkOutDate}</strong>
                  </div>
                  <div className="rounded bg-[#0B0B0B] border border-white/10 p-3">
                    <span className="text-[#A89F8E] block">Guests</span>
                    <strong className="text-sm text-[#F8F4E9]">{nextStay.adults}A / {nextStay.children}C</strong>
                  </div>
                </div>
                <div className="pt-2 flex flex-wrap gap-3">
                  <Link href="/guest/bookings" className="elaris-btn-gold text-xs">
                    Manage Booking <ArrowRight size={14} />
                  </Link>
                  <Link href={`/rooms/${nextStay.roomTypeSlug}`} className="elaris-btn-outline text-xs">
                    View Suite Details
                  </Link>
                </div>
              </>
            ) : (
              <div className="space-y-4">
                <h2 className="elaris-serif text-3xl text-[#F8F4E9]">No Upcoming Reservations Yet</h2>
                <p className="text-sm text-[#A89F8E]">
                  Describe your ideal stay to our Gemini AI Concierge or search real-time suite availability directly.
                </p>
                <Link href="/guest/ai" className="elaris-btn-gold text-xs">
                  <Sparkles size={15} /> Plan a Stay with AI
                </Link>
              </div>
            )}
          </section>

          <section className="lg:col-span-5 elaris-card p-7 space-y-4">
            <p className="elaris-eyebrow">Quick Services</p>
            <h2 className="elaris-serif text-3xl text-[#F8F4E9]">Guest Care &amp; Preferences</h2>
            <div className="space-y-3">
              <Link href="/guest/ai" className="block rounded border border-white/10 bg-[#0B0B0B] p-4 hover:border-[#D4AF37]/50 transition-colors">
                <p className="text-sm font-medium text-[#E8CF91]">AI Reservation Concierge →</p>
                <p className="text-xs text-[#A89F8E] mt-0.5">Match quiet-wing, high-floor, or family suites in English, Urdu, or Roman Urdu.</p>
              </Link>
              <Link href="/guest/lost-and-found" className="block rounded border border-white/10 bg-[#0B0B0B] p-4 hover:border-[#D4AF37]/50 transition-colors">
                <p className="text-sm font-medium text-[#E8CF91]">Left-Behind Box Recovery →</p>
                <p className="text-xs text-[#A89F8E] mt-0.5">Report a forgotten item linked to your stay and answer neutral verification questions.</p>
              </Link>
              <Link href="/guest/profile" className="block rounded border border-white/10 bg-[#0B0B0B] p-4 hover:border-[#D4AF37]/50 transition-colors">
                <p className="text-sm font-medium text-[#E8CF91]">Stay Preferences &amp; Security →</p>
                <p className="text-xs text-[#A89F8E] mt-0.5">Update bed/floor/language preferences or change your password.</p>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
