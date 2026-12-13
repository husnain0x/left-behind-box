"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowRight,
  BedDouble,
  Building2,
  Calendar,
  Compass,
  Dumbbell,
  Maximize2,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  UtensilsCrossed,
  Waves,
} from "lucide-react";
import type { RoomTypeRecord } from "@/lib/reservations/engine";

gsap.registerPlugin(ScrollTrigger);

interface HomeExperienceProps {
  roomTypes: RoomTypeRecord[];
  defaultCheckIn: string;
  defaultCheckOut: string;
}

const FACILITIES_PREVIEW = [
  {
    title: "Lumière Fine Dining",
    subtitle: "Seasonal Gastronomy & Sommelier Cellar",
    description:
      "Candlelit architectural dining room set in black marble and warm brass, offering chef-curated evening tasting menus and private dining tables.",
    image: "/images/elaris/facility-dining.webp",
    icon: UtensilsCrossed,
  },
  {
    title: "Obsidian Thermal Sanctuary",
    subtitle: "Heated Indoor Infinity Pool & Spa",
    description:
      "Mirror-still heated indoor thermal pool framed by dark slate columns, steam suites, and serene acoustic stillness for total restoration.",
    image: "/images/elaris/facility-spa-pool.webp",
    icon: Waves,
  },
];

const EXTRA_FACILITIES = [
  { icon: Dumbbell, title: "Private Fitness Atelier", copy: "Technogym strength & cardio pavilion open 24 hours to resident guests." },
  { icon: Building2, title: "Executive Skyline Lounge", copy: "Quiet upper-floor salon with private work suites and artisanal refreshments." },
  { icon: Compass, title: "24-Hour Personal Concierge", copy: "Tailored itinerary support, airport transfers, and in-stay care." },
  { icon: ShieldCheck, title: "Left-Behind Box Care", copy: "AI-assisted, privacy-safe recovery if anything is forgotten after checkout." },
];

export function HomeExperience({ roomTypes, defaultCheckIn, defaultCheckOut }: HomeExperienceProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);

  const [checkIn, setCheckIn] = useState(defaultCheckIn);
  const [checkOut, setCheckOut] = useState(defaultCheckOut);
  const [adults, setAdults] = useState("2");
  const [children, setChildren] = useState("0");
  const [roomTypeId, setRoomTypeId] = useState("");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = gsap.context(() => {
      // Cinematic hero entrance matching 600–900ms luxury motion curve
      gsap.from(".hero-stagger", {
        y: 26,
        opacity: 0,
        duration: 0.85,
        stagger: 0.1,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });

      gsap.fromTo(
        ".hero-bg-image",
        { scale: 1.07 },
        { scale: 1.0, duration: 1.4, ease: "power2.out" },
      );

      // Editorial scroll reveals for below-the-fold sections
      gsap.utils.toArray<HTMLElement>(".reveal-section").forEach((section) => {
        gsap.from(section, {
          y: 28,
          opacity: 0,
          duration: 0.7,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: section,
            start: "top 84%",
            once: true,
          },
        });
      });
    }, root);

    return () => ctx.revert();
  }, []);

  function handleAvailabilitySubmit(e: FormEvent) {
    e.preventDefault();
    const qs = new URLSearchParams({
      checkIn,
      checkOut,
      adults,
      children,
      ...(roomTypeId ? { roomTypeId } : {}),
    });
    router.push(`/reserve?${qs.toString()}`);
  }

  return (
    <div ref={rootRef}>
      {/* ====================================================================
          1. CINEMATIC HERO — Faithfully crafted from the Élaris Reference
          ==================================================================== */}
      <section
        className="relative min-h-[92vh] flex items-center overflow-hidden bg-[#080808]"
        aria-labelledby="elaris-hero-heading"
      >
        <div className="absolute inset-0">
          <Image
            src="/images/elaris/hero-lobby.webp"
            alt="Élaris Hotels grand obsidian and marble lobby with luminous crystal chandelier"
            fill
            priority
            sizes="100vw"
            className="hero-bg-image object-cover object-center"
          />
          {/* Left obsidian vignette matching reference contrast while letting chandelier glow on right */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(96deg, rgba(8,8,8,0.96) 0%, rgba(8,8,8,0.88) 32%, rgba(8,8,8,0.48) 58%, rgba(8,8,8,0.16) 100%)",
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-44"
            style={{
              background: "linear-gradient(to top, #080808 0%, rgba(8,8,8,0.55) 55%, transparent 100%)",
            }}
          />
        </div>

        <div className="elaris-container relative z-10 pt-28 pb-24 lg:pt-36 lg:pb-32">
          <div className="max-w-2xl space-y-5">
            <h1
              id="elaris-hero-heading"
              className="hero-stagger elaris-serif text-[3.25rem] sm:text-[4.35rem] lg:text-[5.25rem] font-medium leading-[1.02] tracking-[-0.01em] text-[#F8F4E9]"
            >
              Élaris Hotels
            </h1>
            <p className="hero-stagger elaris-serif italic text-[1.5rem] sm:text-[1.9rem] lg:text-[2.15rem] font-normal leading-snug text-[#F0E6D2]">
              Every Stay, Extraordinary.
            </p>
            <p className="hero-stagger text-[0.98rem] sm:text-[1.06rem] leading-relaxed text-[#D8D1C3] max-w-lg font-light">
              An exclusive hospitality experience defined by luxury, comfort and intelligent service.
            </p>

            <div className="hero-stagger pt-4 flex flex-wrap items-center gap-4">
              <Link href="/reserve" className="elaris-btn-gold group">
                <span>Reserve Your Stay</span>
                <ArrowRight size={17} className="transition-transform group-hover:translate-x-1" />
              </Link>
              <Link href="/rooms" className="elaris-btn-outline">
                Explore Suites
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          2. REAL-TIME RESERVATION SEARCH BAR (Deterministic — No AI Required)
          ==================================================================== */}
      <section className="relative z-20 -mt-12 pb-16" aria-label="Search room availability">
        <div className="elaris-container">
          <form
            onSubmit={handleAvailabilitySubmit}
            className="rounded-md border border-[#D4AF37]/30 bg-[#111110]/95 backdrop-blur-md p-5 sm:p-6 shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12 items-end">
              <div className="lg:col-span-2">
                <label htmlFor="home-checkin" className="block text-[0.7rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-2">
                  Check-in
                </label>
                <div className="relative">
                  <input
                    id="home-checkin"
                    type="date"
                    value={checkIn}
                    min={defaultCheckIn}
                    onChange={(e) => setCheckIn(e.target.value)}
                    required
                    className="elaris-input text-sm"
                  />
                </div>
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="home-checkout" className="block text-[0.7rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-2">
                  Checkout
                </label>
                <input
                  id="home-checkout"
                  type="date"
                  value={checkOut}
                  min={checkIn}
                  onChange={(e) => setCheckOut(e.target.value)}
                  required
                  className="elaris-input text-sm"
                />
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="home-adults" className="block text-[0.7rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-2">
                  Adults
                </label>
                <select
                  id="home-adults"
                  value={adults}
                  onChange={(e) => setAdults(e.target.value)}
                  className="elaris-select text-sm"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>{n} {n === 1 ? "Adult" : "Adults"}</option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-1">
                <label htmlFor="home-children" className="block text-[0.7rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-2">
                  Children
                </label>
                <select
                  id="home-children"
                  value={children}
                  onChange={(e) => setChildren(e.target.value)}
                  className="elaris-select text-sm"
                >
                  {[0, 1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="home-roomtype" className="block text-[0.7rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-2">
                  Suite Preference
                </label>
                <select
                  id="home-roomtype"
                  value={roomTypeId}
                  onChange={(e) => setRoomTypeId(e.target.value)}
                  className="elaris-select text-sm"
                >
                  <option value="">All Suites</option>
                  {roomTypes.map((rt) => (
                    <option key={rt.id} value={rt.id}>{rt.name}</option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3 flex gap-2.5">
                <button type="submit" className="elaris-btn-gold flex-1 whitespace-nowrap text-sm">
                  <Search size={16} />
                  <span>Search Availability</span>
                </button>
              </div>
            </div>

            <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-[#A89F8E]">
              <span className="inline-flex items-center gap-2">
                <Calendar size={14} className="text-[#D4AF37]" />
                Real-time PostgreSQL availability — instant confirmation, zero double bookings.
              </span>
              <Link
                href="/reserve?mode=ai"
                className="inline-flex items-center gap-1.5 text-[#E8CF91] hover:text-[#D4AF37] font-medium transition-colors"
              >
                <Sparkles size={14} />
                Prefer natural language? Try AI Reservation Concierge →
              </Link>
            </div>
          </form>
        </div>
      </section>

      {/* ====================================================================
          3. FEATURED ROOMS & SUITES
          ==================================================================== */}
      <section className="reveal-section py-20 lg:py-28 bg-[#0B0B0B]" aria-labelledby="suites-heading">
        <div className="elaris-container">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
            <div className="space-y-3">
              <p className="elaris-eyebrow">Accommodations</p>
              <h2 id="suites-heading" className="elaris-serif text-4xl sm:text-5xl font-medium text-[#F8F4E9]">
                Rooms &amp; Private Suites
              </h2>
              <p className="text-[#A89F8E] max-w-xl text-sm sm:text-base">
                Crafted in dark walnut, bronze marble, and warm architectural lighting. Every category connects directly to live room inventory.
              </p>
            </div>
            <Link href="/rooms" className="elaris-btn-outline self-start md:self-auto">
              View All {roomTypes.length} Categories
              <ArrowRight size={16} />
            </Link>
          </div>

          <div className="grid gap-7 md:grid-cols-2 lg:grid-cols-3">
            {roomTypes.slice(0, 3).map((room) => (
              <article
                key={room.id}
                className="elaris-card elaris-card-hover group overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-[#141414]">
                  <Image
                    src={room.heroImage}
                    alt={room.name}
                    fill
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                    className="elaris-img-zoom object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0D]/80 via-transparent to-transparent" />
                  <span className="absolute bottom-3 left-4 text-[0.68rem] uppercase tracking-[0.2em] text-[#E8CF91] bg-[#0D0D0D]/80 border border-[#D4AF37]/35 px-2.5 py-1 rounded">
                    {room.sizeSqm} m²
                  </span>
                </div>

                <div className="p-6 flex flex-col flex-1">
                  <p className="text-xs uppercase tracking-[0.18em] text-[#C9A96E]">{room.subtitle}</p>
                  <h3 className="elaris-serif text-2xl font-medium text-[#F8F4E9] mt-1">{room.name}</h3>
                  <p className="text-sm text-[#A89F8E] mt-2.5 leading-relaxed line-clamp-3">{room.description}</p>

                  <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#D8D1C3]">
                    <span className="inline-flex items-center gap-1.5">
                      <BedDouble size={14} className="text-[#D4AF37]" /> {room.bedConfiguration}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Users size={14} className="text-[#D4AF37]" /> Up to {room.maxOccupancy} guests
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Maximize2 size={14} className="text-[#D4AF37]" /> {room.reservableRooms} active {room.reservableRooms === 1 ? "suite" : "suites"}
                    </span>
                  </div>

                  <div className="mt-6 pt-2 flex items-center justify-between gap-3">
                    <Link
                      href={`/rooms/${room.slug}`}
                      className="text-sm font-medium text-[#E8CF91] hover:text-[#D4AF37] inline-flex items-center gap-1.5 transition-colors"
                    >
                      Suite Details <ArrowRight size={15} />
                    </Link>
                    <Link
                      href={`/reserve?roomTypeId=${room.id}&checkIn=${defaultCheckIn}&checkOut=${defaultCheckOut}`}
                      className="text-xs uppercase tracking-[0.16em] border border-[#D4AF37]/40 px-3.5 py-2 rounded text-[#F8F4E9] hover:border-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors"
                    >
                      Check Dates
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ====================================================================
          4. AI HOSPITALITY SECTION — Grounded Level 3 Reservation Concierge
          ==================================================================== */}
      <section className="reveal-section py-20 lg:py-28 bg-[#080808] border-y border-[#D4AF37]/15" aria-labelledby="ai-concierge-heading">
        <div className="elaris-container">
          <div className="grid gap-12 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="elaris-eyebrow">Intelligent Hospitality</p>
              <h2 id="ai-concierge-heading" className="elaris-serif text-4xl sm:text-5xl font-medium text-[#F8F4E9] leading-tight">
                Describe Your Ideal Stay. <span className="italic text-[#E8CF91]">Verified in Real Time.</span>
              </h2>
              <p className="text-[#D8D1C3] leading-relaxed text-sm sm:text-base">
                Our AI Reservation Concierge understands natural-language requests in English, Urdu, and Roman Urdu —
                extracting dates, guest count, floor elevation, quiet-wing placement, and accessibility needs — before
                verifying every recommendation deterministically against live PostgreSQL availability.
              </p>

              <ul className="space-y-3 text-sm text-[#D8D1C3] pt-2">
                <li className="flex items-start gap-3">
                  <span className="mt-1 h-2 w-2 rounded-full bg-[#D4AF37] shrink-0" />
                  <span>Zero invented rooms or unverified dates — availability is always enforced by database constraints.</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="mt-1 h-2 w-2 rounded-full bg-[#D4AF37] shrink-0" />
                  <span>Asks concise clarifying questions when dates or guest counts are missing, and suggests verified alternatives when full.</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="mt-1 h-2 w-2 rounded-full bg-[#D4AF37] shrink-0" />
                  <span>Explicit guest confirmation is always required before booking, with full manual search fallback if AI is unavailable.</span>
                </li>
              </ul>

              <div className="pt-4">
                <Link href="/reserve?mode=ai" className="elaris-btn-gold">
                  <Sparkles size={16} />
                  Open AI Reservation Assistant
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="elaris-card p-6 sm:p-8 border-[#D4AF37]/30 space-y-5">
                <div className="flex items-center justify-between text-xs uppercase tracking-[0.18em] text-[#C9A96E]">
                  <span>Sample Concierge Request</span>
                  <span className="text-[#5FB889]">Database-Grounded</span>
                </div>

                <div className="rounded bg-[#0B0B0B] border border-white/10 p-4 text-sm italic text-[#F8F4E9]">
                  “I need a quiet room for two adults from December 20 to December 23, preferably on a higher floor with a king-size bed.”
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  {["2 Adults", "Dec 20 → Dec 23", "Quiet Wing", "High Floor", "King Bed", "Live SQL Check"].map((tag) => (
                    <span
                      key={tag}
                      className="rounded border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3 py-1.5 text-center text-[#E8CF91]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="rounded bg-[#141413] border border-[#D4AF37]/25 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="elaris-serif text-xl text-[#F8F4E9]">Room 801 · Deluxe King</strong>
                    <span className="text-xs font-semibold text-[#0D0D0D] bg-[#D4AF37] px-2.5 py-0.5 rounded">
                      Floor 8 · Quiet Wing
                    </span>
                  </div>
                  <p className="text-xs text-[#A89F8E] leading-relaxed">
                    Verified open in PostgreSQL inventory. Matches king bed configuration, elevated Floor 8 skyline quiet zone, and 2-adult capacity.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          5. FACILITIES & EXPERIENCES (Demonstration Hotel Amenities)
          ==================================================================== */}
      <section className="reveal-section py-20 lg:py-28 bg-[#0B0B0B]" aria-labelledby="facilities-heading">
        <div className="elaris-container">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
            <div className="space-y-3">
              <p className="elaris-eyebrow">Curated Experiences</p>
              <h2 id="facilities-heading" className="elaris-serif text-4xl sm:text-5xl font-medium text-[#F8F4E9]">
                Dining, Wellness &amp; Serenity
              </h2>
              <p className="text-xs text-[#8C734A]">
                Demonstration hospitality showcase illustrating Élaris guest experiences.
              </p>
            </div>
            <Link href="/facilities" className="elaris-btn-outline self-start md:self-auto">
              Explore All Facilities <ArrowRight size={16} />
            </Link>
          </div>

          <div className="grid gap-7 lg:grid-cols-2 mb-8">
            {FACILITIES_PREVIEW.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.title} className="elaris-card elaris-card-hover group overflow-hidden">
                  <div className="relative aspect-[16/9] overflow-hidden">
                    <Image
                      src={item.image}
                      alt={item.title}
                      fill
                      sizes="(max-width: 1024px) 100vw, 50vw"
                      className="elaris-img-zoom object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0B] via-[#0B0B0B]/20 to-transparent" />
                  </div>
                  <div className="p-7 space-y-2.5">
                    <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#C9A96E]">
                      <Icon size={15} className="text-[#D4AF37]" />
                      {item.subtitle}
                    </div>
                    <h3 className="elaris-serif text-3xl font-medium text-[#F8F4E9]">{item.title}</h3>
                    <p className="text-sm text-[#A89F8E] leading-relaxed">{item.description}</p>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {EXTRA_FACILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="elaris-card p-5 space-y-2.5">
                  <Icon size={20} className="text-[#D4AF37]" />
                  <h3 className="elaris-serif text-xl text-[#F8F4E9]">{item.title}</h3>
                  <p className="text-xs leading-relaxed text-[#A89F8E]">{item.copy}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====================================================================
          6. LEFT-BEHIND BOX — "Your Belongings. Our Responsibility."
          ==================================================================== */}
      <section className="reveal-section py-20 lg:py-28 bg-[#080808] border-t border-[#D4AF37]/20" aria-labelledby="lbb-heading">
        <div className="elaris-container">
          <div className="elaris-card border-[#D4AF37]/30 p-8 sm:p-12 lg:p-14 grid gap-10 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-4">
              <p className="elaris-eyebrow">Élaris Guest Care · Left-Behind Box</p>
              <h2 id="lbb-heading" className="elaris-serif text-4xl sm:text-5xl font-medium text-[#F8F4E9] leading-tight">
                Your Belongings. <span className="italic text-[#E8CF91]">Our Responsibility.</span>
              </h2>
              <p className="text-sm sm:text-base text-[#D8D1C3] leading-relaxed max-w-2xl">
                True hospitality extends beyond checkout. Left-Behind Box pairs your verified hotel stay records with
                grounded Level 3 semantic AI so everyday descriptions — in English, Urdu, or Roman Urdu — can be matched
                against housekeeping custody logs without ever exposing private inventory publicly.
              </p>
              <div className="pt-3 flex flex-wrap gap-3.5">
                <Link href="/lost-and-found" className="elaris-btn-gold">
                  Report a Forgotten Item <ArrowRight size={16} />
                </Link>
                <Link href="/report/status" className="elaris-btn-outline">
                  Check Recovery Status
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 grid gap-3.5">
              {[
                {
                  step: "01",
                  title: "Verified Stay Evidence",
                  copy: "Actual Front Desk check-in and checkout records inform recovery without assuming ownership automatically.",
                },
                {
                  step: "02",
                  title: "Privacy-Safe AI Matching",
                  copy: "Gemini semantic embeddings match paraphrases and trigger neutral clarifying questions when items look similar.",
                },
                {
                  step: "03",
                  title: "Human-Authorized Handover",
                  copy: "Authorized Front Desk and Managers verify every claim and approve sensitive releases in person.",
                },
              ].map((card) => (
                <div key={card.step} className="rounded border border-white/10 bg-[#0D0D0D]/80 p-4 flex gap-4">
                  <span className="elaris-serif text-2xl text-[#D4AF37] font-semibold leading-none">{card.step}</span>
                  <div>
                    <h3 className="text-sm font-semibold text-[#F8F4E9]">{card.title}</h3>
                    <p className="text-xs text-[#A89F8E] mt-1 leading-relaxed">{card.copy}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
