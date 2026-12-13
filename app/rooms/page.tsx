import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BedDouble, Check, Sparkles, Tag, Users } from "lucide-react";
import { SuiteFavoriteButton } from "@/components/elaris/suite-favorite-button";
import { getGuest } from "@/lib/guest-session";
import { formatMoney } from "@/lib/pricing/money";
import { addDaysIso, getHotelTodayIso, listRoomTypesWithGallery } from "@/lib/reservations/engine";

export const metadata: Metadata = {
  title: "Rooms & Suites",
  description:
    "Explore Élaris Hotels Deluxe Rooms, Executive Suites, Premium Family Suites, and the Penthouse Presidential Suite with real-time availability.",
};

export const dynamic = "force-dynamic";

export default async function RoomsCataloguePage() {
  const [roomTypes, todayIso, guest] = await Promise.all([
    listRoomTypesWithGallery(),
    getHotelTodayIso().catch(() => new Date().toISOString().slice(0, 10)),
    getGuest(),
  ]);

  const checkIn = addDaysIso(todayIso, 2);
  const checkOut = addDaysIso(todayIso, 4);

  return (
    <div className="pb-24">
      <section className="border-b border-[#D4AF37]/20 bg-[#0A0A0A] py-16 sm:py-24">
        <div className="elaris-container flex flex-col lg:flex-row lg:items-end justify-between gap-8">
          <div className="space-y-4 max-w-2xl">
            <p className="elaris-eyebrow">Élaris Accommodations</p>
            <h1 className="elaris-serif text-4xl sm:text-6xl font-medium text-[#F8F4E9]">
              Rooms &amp; Private Suites
            </h1>
            <p className="text-[#D8D1C3] text-sm sm:text-base leading-relaxed">
              Every suite category is linked directly to real PostgreSQL room inventory with floor, wing, quiet-zone,
              and accessibility attributes — ready for direct or AI-assisted booking.
            </p>
          </div>
          <Link href="/reserve?mode=ai" className="elaris-btn-gold self-start lg:self-auto">
            <Sparkles size={16} />
            Match a Suite with AI
          </Link>
        </div>
      </section>

      <section className="elaris-container pt-14 space-y-12">
        {roomTypes.map((room, index) => (
          <article
            key={room.id}
            className="elaris-card elaris-card-hover group overflow-hidden grid lg:grid-cols-12"
          >
            <div className={`relative lg:col-span-6 aspect-[16/10] lg:aspect-auto lg:min-h-[380px] overflow-hidden ${index % 2 === 1 ? "lg:order-2" : ""}`}>
              <Image
                src={room.heroImage}
                alt={room.name}
                fill
                priority={index === 0}
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="elaris-img-zoom object-cover"
              />
              <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
                <div className="flex gap-2">
                  <span className="rounded bg-[#0D0D0D]/85 border border-[#D4AF37]/40 px-3 py-1 text-xs text-[#E8CF91]">
                    {room.sizeSqm} m²
                  </span>
                  <span className="rounded bg-[#0D0D0D]/85 border border-white/15 px-3 py-1 text-xs text-[#F8F4E9]">
                    {room.reservableRooms} active {room.reservableRooms === 1 ? "room" : "rooms"}
                  </span>
                </div>
                <SuiteFavoriteButton roomTypeId={room.id} guestSignedIn={Boolean(guest)} />
              </div>
            </div>

            <div className="lg:col-span-6 p-7 sm:p-10 flex flex-col justify-between">
              <div className="space-y-4">
                <p className="text-xs uppercase tracking-[0.2em] text-[#C9A96E]">{room.subtitle}</p>
                <h2 className="elaris-serif text-3xl sm:text-4xl font-medium text-[#F8F4E9]">{room.name}</h2>
                <p className="text-sm text-[#A89F8E] leading-relaxed">{room.description}</p>

                <div className="flex flex-wrap gap-4 py-3 border-y border-white/10 text-xs text-[#D8D1C3]">
                  <span className="inline-flex items-center gap-1.5">
                    <BedDouble size={15} className="text-[#D4AF37]" /> {room.bedConfiguration}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users size={15} className="text-[#D4AF37]" /> Up to {room.maxOccupancy} guests ({room.maxAdults} adults, {room.maxChildren} children)
                  </span>
                </div>

                <ul className="grid sm:grid-cols-2 gap-2 pt-1 text-xs text-[#D8D1C3]">
                  {room.amenities.slice(0, 6).map((a) => (
                    <li key={a} className="inline-flex items-center gap-2">
                      <Check size={13} className="text-[#D4AF37] shrink-0" />
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  {room.weekdayNightlyMinor !== null ? (
                    <>
                      <p className="elaris-serif text-2xl text-[#E8CF91] leading-none">
                        {formatMoney(room.weekdayNightlyMinor, room.currency)}
                        <span className="text-xs font-sans text-[#A89F8E]"> / weekday night</span>
                      </p>
                      <p className="text-[0.7rem] text-[#8C734A] inline-flex items-center gap-1.5">
                        <Tag size={11} className="text-[#D4AF37]" />
                        Weekend: {room.weekendNightlyMinor ? formatMoney(room.weekendNightlyMinor, room.currency) : "—"} · Demo rate (no real charge)
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-[#8C734A]">{room.rateNotice}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-3">
                  <Link href={`/rooms/${room.slug}`} className="elaris-btn-outline text-sm">
                    Explore Suite
                  </Link>
                  <Link
                    href={`/reserve?roomTypeId=${room.id}&checkIn=${checkIn}&checkOut=${checkOut}`}
                    className="elaris-btn-gold text-sm"
                  >
                    Reserve <ArrowRight size={15} />
                  </Link>
                </div>
              </div>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
