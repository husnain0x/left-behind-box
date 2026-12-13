import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Bell, CalendarCheck, Heart, History, ShieldCheck, Sparkles, Tag } from "lucide-react";
import { DigitalReservationCard } from "@/components/elaris/digital-reservation-card";
import { GuestPortalNav } from "@/components/elaris/guest-portal-shell";
import { database } from "@/lib/database";
import { requireGuest } from "@/lib/guest-session";
import { listActivePromotions } from "@/lib/promotions/engine";
import { listReservationsForGuest, listRoomTypesWithGallery } from "@/lib/reservations/engine";

export const metadata: Metadata = {
  title: "Guest Overview",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuestOverviewPage() {
  const guest = await requireGuest();
  const [reservations, notifRes, lostRes, prefRes, promotions, allRoomTypes] = await Promise.all([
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
    database().query<{ favorite_room_type_ids_json: string[] }>(
      `SELECT favorite_room_type_ids_json FROM guest_profiles WHERE guest_user_id = $1 LIMIT 1`,
      [guest.id],
    ),
    listActivePromotions().catch(() => []),
    listRoomTypesWithGallery().catch(() => []),
  ]);

  const upcoming = reservations.filter((r) => r.status === "confirmed" || r.status === "pending" || r.status === "checked_in");
  const history = reservations.filter((r) => r.status === "checked_out");
  const nonCancelledCount = reservations.filter((r) => ["confirmed", "checked_in", "checked_out"].includes(r.status)).length;
  const nextStay = upcoming[0] ?? null;
  const unread = notifRes.rows[0]?.unread ?? 0;
  const openLost = lostRes.rows[0]?.open_cnt ?? 0;

  const favoriteIds = Array.isArray(prefRes.rows[0]?.favorite_room_type_ids_json)
    ? prefRes.rows[0].favorite_room_type_ids_json
    : [];
  const favoriteSuites = allRoomTypes.filter((rt) => favoriteIds.includes(rt.id));

  // Tailor top 2 relevant demonstration offers honestly for this guest's history
  const relevantOffers = promotions
    .filter((p) => {
      if (p.rules.firstBookingOnly && nonCancelledCount > 0) return false;
      if (p.rules.returningGuestOnly && nonCancelledCount === 0) return false;
      return true;
    })
    .slice(0, 2);

  return (
    <div className="pb-20">
      <GuestPortalNav guestName={guest.name} guestEmail={guest.email} unreadNotifications={unread} />

      <div className="elaris-container pt-8 sm:pt-10 space-y-8">
        {/* Compact High-Value Metrics */}
        <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Upcoming Stays", value: upcoming.length, href: "/guest/bookings", icon: CalendarCheck },
            { label: "Completed Stays", value: history.length, href: "/guest/bookings?tab=history", icon: History },
            { label: "Notifications", value: unread, href: "/guest/notifications", icon: Bell },
            { label: "Lost-Item Reports", value: openLost, href: "/guest/lost-and-found", icon: ShieldCheck },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <Link key={stat.label} href={stat.href} className="elaris-card elaris-card-hover p-4 sm:p-5 space-y-1.5 block">
                <div className="flex items-center justify-between text-[#C9A96E]">
                  <span className="text-[0.68rem] uppercase tracking-[0.14em]">{stat.label}</span>
                  <Icon size={16} className="text-[#D4AF37]" />
                </div>
                <p className="elaris-serif text-3xl sm:text-4xl text-[#F8F4E9]">{stat.value}</p>
              </Link>
            );
          })}
        </div>

        {/* Upcoming Stay Digital Reservation Pass */}
        {nextStay ? (
          <section className="space-y-3" aria-labelledby="upcoming-pass-heading">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="elaris-eyebrow">Upcoming Stay</p>
                <h2 id="upcoming-pass-heading" className="elaris-serif text-3xl text-[#F8F4E9] mt-0.5">
                  Your Digital Reservation Pass
                </h2>
              </div>
              <Link href="/guest/bookings" className="text-xs text-[#E8CF91] hover:text-[#D4AF37] inline-flex items-center gap-1">
                Manage Booking <ArrowRight size={13} />
              </Link>
            </div>
            <DigitalReservationCard reservation={nextStay} compact />
          </section>
        ) : (
          <section className="elaris-pass-surface rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-2">
              <p className="elaris-eyebrow">Plan Your Next Escape</p>
              <h2 className="elaris-serif text-3xl text-[#F8F4E9]">No Upcoming Reservations Yet</h2>
              <p className="text-xs sm:text-sm text-[#D8D1C3] max-w-xl">
                Explore live calendar availability with transparent demonstration rates or describe your stay to our Gemini AI Concierge.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link href="/reserve" className="elaris-btn-gold text-xs">
                Reserve Your Stay <ArrowRight size={14} />
              </Link>
              <Link href="/guest/ai" className="elaris-btn-outline text-xs">
                <Sparkles size={14} /> AI Concierge
              </Link>
            </div>
          </section>
        )}

        {/* Personalized Privileges + Saved Suites + Quick Services */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="lg:col-span-7 elaris-card border-[#D4AF37]/25 p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="elaris-eyebrow">Your Privileges</p>
                <h2 className="elaris-serif text-2xl sm:text-3xl text-[#F8F4E9] mt-0.5">Eligible Demonstration Offers</h2>
              </div>
              <Link href="/offers" className="text-xs text-[#E8CF91] hover:text-[#D4AF37]">
                All Offers →
              </Link>
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2">
              {relevantOffers.map((promo) => (
                <div key={promo.id} className="rounded-md border border-[#D4AF37]/30 bg-[#0C0C0B] p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[0.65rem] uppercase tracking-[0.16em] text-[#E8CF91]">
                        <Tag size={11} className="text-[#D4AF37]" /> {promo.badgeLabel}
                      </span>
                      <span className="font-mono text-xs text-[#C9A96E]">{promo.code}</span>
                    </div>
                    <h3 className="elaris-serif text-xl text-[#F8F4E9]">{promo.name}</h3>
                    <p className="text-xs text-[#A89F8E] leading-relaxed">{promo.tagline}</p>
                  </div>
                  <Link
                    href={`/reserve?promo=${encodeURIComponent(promo.code)}`}
                    className="text-xs font-medium text-[#E8CF91] hover:text-[#D4AF37] inline-flex items-center gap-1"
                  >
                    Use {promo.code} <ArrowRight size={13} />
                  </Link>
                </div>
              ))}
            </div>

            {favoriteSuites.length > 0 && (
              <div className="pt-4 border-t border-white/10 space-y-2.5">
                <p className="text-xs uppercase tracking-[0.18em] text-[#C9A96E] inline-flex items-center gap-1.5">
                  <Heart size={12} className="text-[#D4AF37] fill-[#D4AF37]" /> Your Saved Suites
                </p>
                <div className="flex flex-wrap gap-2">
                  {favoriteSuites.map((rt) => (
                    <Link
                      key={rt.id}
                      href={`/rooms/${rt.slug}`}
                      className="rounded border border-[#D4AF37]/35 bg-[#121210] px-3 py-1.5 text-xs text-[#F8F4E9] hover:border-[#D4AF37]"
                    >
                      {rt.name} →
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="lg:col-span-5 elaris-card p-6 space-y-3.5">
            <p className="elaris-eyebrow">Guest Services</p>
            <h2 className="elaris-serif text-2xl sm:text-3xl text-[#F8F4E9]">Concierge &amp; Recovery</h2>
            <div className="space-y-2.5">
              <Link href="/guest/ai" className="block rounded border border-white/10 bg-[#0B0B0B] p-4 hover:border-[#D4AF37]/50 transition-colors">
                <p className="text-sm font-medium text-[#E8CF91]">AI Reservation Concierge →</p>
                <p className="text-xs text-[#A89F8E] mt-0.5">Match quiet-wing, high-floor, or family suites with live pricing &amp; offers.</p>
              </Link>
              <Link href="/guest/lost-and-found" className="block rounded border border-white/10 bg-[#0B0B0B] p-4 hover:border-[#D4AF37]/50 transition-colors">
                <p className="text-sm font-medium text-[#E8CF91]">Left-Behind Box Guest Care →</p>
                <p className="text-xs text-[#A89F8E] mt-0.5">Report forgotten items linked to your stay with privacy-safe AI verification.</p>
              </Link>
              <Link href="/guest/profile" className="block rounded border border-white/10 bg-[#0B0B0B] p-4 hover:border-[#D4AF37]/50 transition-colors">
                <p className="text-sm font-medium text-[#E8CF91]">Profile &amp; Preferences →</p>
                <p className="text-xs text-[#A89F8E] mt-0.5">Update bed/floor preferences, language, or account security.</p>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
