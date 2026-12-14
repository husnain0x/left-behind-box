import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Accessibility,
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Check,
  Maximize2,
  Sparkles,
  Users,
  VolumeX,
} from "lucide-react";
import { RoomGallery } from "@/components/elaris/room-gallery";
import { SuiteFavoriteButton } from "@/components/elaris/suite-favorite-button";
import { getGuest } from "@/lib/guest-session";
import { formatMoney } from "@/lib/pricing/money";
import { addDaysIso, getHotelTodayIso, getRoomTypeBySlug } from "@/lib/reservations/engine";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getRoomTypeBySlug(slug).catch(() => null);
  if (!detail) return { title: "Suite Not Found" };
  return {
    title: detail.roomType.name,
    description: detail.roomType.description,
  };
}

export default async function RoomDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [detail, todayIso, guest] = await Promise.all([
    getRoomTypeBySlug(slug),
    getHotelTodayIso().catch(() => new Date().toISOString().slice(0, 10)),
    getGuest(),
  ]);
  if (!detail) notFound();

  const { roomType, rooms } = detail;
  const checkIn = addDaysIso(todayIso, 2);
  const checkOut = addDaysIso(todayIso, 4);

  return (
    <div className="pb-24">
      <div className="elaris-container pt-10 pb-6">
        <Link
          href="/rooms"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#C9A96E] hover:text-[#E8CF91] transition-colors"
        >
          <ArrowLeft size={14} /> All Rooms &amp; Suites
        </Link>
      </div>

      <section className="elaris-container grid gap-10 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2.5">
              <p className="elaris-eyebrow">{roomType.subtitle}</p>
              <h1 className="elaris-serif elaris-heading-section font-medium text-[#F8F4E9]">
                {roomType.name}
              </h1>
            </div>
            <SuiteFavoriteButton roomTypeId={roomType.id} roomSlug={roomType.slug} guestSignedIn={Boolean(guest)} />
          </div>

          <RoomGallery images={roomType.images} />

          <div className="elaris-card p-7 space-y-5">
            <h2 className="elaris-serif text-3xl text-[#F8F4E9]">Suite Overview</h2>
            <p className="text-[#D8D1C3] leading-relaxed text-sm sm:text-base">{roomType.description}</p>

            <div className="grid sm:grid-cols-3 gap-4 pt-4 border-t border-white/10">
              <div className="rounded bg-[#0B0B0B] border border-white/10 p-4">
                <BedDouble size={18} className="text-[#D4AF37] mb-2" />
                <p className="text-[0.7rem] uppercase tracking-[0.18em] text-[#A89F8E]">Bed Configuration</p>
                <p className="text-sm font-medium text-[#F8F4E9] mt-1">{roomType.bedConfiguration}</p>
              </div>
              <div className="rounded bg-[#0B0B0B] border border-white/10 p-4">
                <Users size={18} className="text-[#D4AF37] mb-2" />
                <p className="text-[0.7rem] uppercase tracking-[0.18em] text-[#A89F8E]">Occupancy</p>
                <p className="text-sm font-medium text-[#F8F4E9] mt-1">
                  Up to {roomType.maxOccupancy} ({roomType.maxAdults}A / {roomType.maxChildren}C)
                </p>
              </div>
              <div className="rounded bg-[#0B0B0B] border border-white/10 p-4">
                <Maximize2 size={18} className="text-[#D4AF37] mb-2" />
                <p className="text-[0.7rem] uppercase tracking-[0.18em] text-[#A89F8E]">Suite Area</p>
                <p className="text-sm font-medium text-[#F8F4E9] mt-1">{roomType.sizeSqm} m²</p>
              </div>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="elaris-card p-7 space-y-4">
              <h2 className="elaris-serif text-2xl text-[#F8F4E9]">Curated Amenities</h2>
              <ul className="space-y-2.5 text-sm text-[#D8D1C3]">
                {roomType.amenities.map((a) => (
                  <li key={a} className="flex items-start gap-2.5">
                    <Check size={15} className="text-[#D4AF37] mt-0.5 shrink-0" />
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="elaris-card p-7 space-y-4">
              <h2 className="elaris-serif text-2xl text-[#F8F4E9]">Accessibility &amp; Inventory</h2>
              <ul className="space-y-2.5 text-sm text-[#D8D1C3]">
                {roomType.accessibilityFeatures.map((f) => (
                  <li key={f} className="flex items-start gap-2.5">
                    <Accessibility size={15} className="text-[#D4AF37] mt-0.5 shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-4 border-t border-white/10 space-y-2">
                <p className="text-xs uppercase tracking-[0.18em] text-[#C9A96E]">Rooms in This Category</p>
                <div className="space-y-2">
                  {rooms.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between text-xs rounded border border-white/10 bg-[#0B0B0B] px-3 py-2"
                    >
                      <span className="text-[#F8F4E9] font-medium">
                        {r.label} · Floor {r.floor} ({r.wing})
                      </span>
                      <span className="inline-flex items-center gap-2 text-[#A89F8E]">
                        {r.isQuietZone && <span className="inline-flex items-center gap-1 text-[#E8CF91]"><VolumeX size={12} /> Quiet</span>}
                        {r.isAccessible && <span className="text-[#E8CF91]">Accessible</span>}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <aside className="lg:col-span-4 lg:sticky lg:top-28 space-y-5">
          <div className="elaris-card border-[#D4AF37]/35 p-6 sm:p-7 space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs uppercase tracking-[0.2em] text-[#C9A96E]">Direct Reservation</p>
              <h2 className="elaris-serif text-3xl text-[#F8F4E9]">Check Availability</h2>
              {roomType.weekdayNightlyMinor !== null ? (
                <div className="pt-1 space-y-0.5">
                  <p className="elaris-serif text-2xl text-[#E8CF91]">
                    {formatMoney(roomType.weekdayNightlyMinor, roomType.currency)}
                    <span className="text-xs font-sans text-[#A89F8E]"> / weekday night</span>
                  </p>
                  <p className="text-[0.72rem] text-[#8C734A]">
                    Weekend demo rate: {roomType.weekendNightlyMinor ? formatMoney(roomType.weekendNightlyMinor, roomType.currency) : "—"} · Eligible for WELCOME10 / STAY3SAVE12
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[#8C734A]">{roomType.rateNotice}</p>
              )}
            </div>

            <form action="/reserve" method="get" className="space-y-4">
              <input type="hidden" name="roomTypeId" value={roomType.id} />
              <div>
                <label htmlFor="detail-checkin" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
                  Check-in Date
                </label>
                <input id="detail-checkin" name="checkIn" type="date" defaultValue={checkIn} min={todayIso} required className="elaris-input" />
              </div>
              <div>
                <label htmlFor="detail-checkout" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
                  Checkout Date
                </label>
                <input id="detail-checkout" name="checkOut" type="date" defaultValue={checkOut} min={checkIn} required className="elaris-input" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="detail-adults" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
                    Adults
                  </label>
                  <select id="detail-adults" name="adults" defaultValue="2" className="elaris-select">
                    {Array.from({ length: roomType.maxAdults }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="detail-children" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
                    Children
                  </label>
                  <select id="detail-children" name="children" defaultValue="0" className="elaris-select">
                    {Array.from({ length: roomType.maxChildren + 1 }, (_, i) => i).map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button type="submit" className="elaris-btn-gold w-full">
                Search Dates <ArrowRight size={16} />
              </button>
            </form>

            <div className="pt-4 border-t border-white/10">
              <Link
                href={`/reserve?mode=ai&prompt=${encodeURIComponent(`I am interested in the ${roomType.name} from ${checkIn} to ${checkOut} for 2 adults.`)}`}
                className="elaris-btn-outline w-full text-sm"
              >
                <Sparkles size={15} className="text-[#D4AF37]" />
                Ask AI About This Suite
              </Link>
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
