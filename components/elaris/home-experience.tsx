"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import useEmblaCarousel from "embla-carousel-react";
import { motion } from "motion/react";
import {
  Archive,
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
  Tag,
  Users,
  UtensilsCrossed,
  Waves,
} from "lucide-react";
import { ElarisMonogram } from "@/components/elaris/brand-mark";
import { ELARIS_SPRINGS, isSaveDataEnabled } from "@/lib/motion/springs";
import { formatMoney } from "@/lib/pricing/money";
import type { PromotionRecord } from "@/lib/promotions/engine";
import type { RoomTypeRecord } from "@/lib/reservations/engine";

gsap.registerPlugin(ScrollTrigger, SplitText, Flip);

interface HomeExperienceProps {
  roomTypes: RoomTypeRecord[];
  promotions: PromotionRecord[];
  defaultCheckIn: string;
  defaultCheckOut: string;
}

const STORY_SCENES = [
  {
    index: "01",
    eyebrow: "The Arrival",
    title: "Obsidian Marble & Candlelit Grandeur",
    copy: "Step from the city into a serene architectural gallery framed by dark veined marble columns, brushed brass light veils, and tranquil acoustic stillness.",
    image: "/images/elaris/hero-lobby.webp",
    ctaLabel: "Discover Élaris",
    ctaHref: "/about",
  },
  {
    index: "02",
    eyebrow: "Private Suites",
    title: "Elevated Residences Above the Skyline",
    copy: "Double-height salons, quiet-wing acoustic doors, and warm ivory linens crafted for restorative sleep and effortless executive focus.",
    image: "/images/elaris/room-presidential-suite.webp",
    ctaLabel: "Explore Suites",
    ctaHref: "/rooms",
  },
  {
    index: "03",
    eyebrow: "Gastronomy",
    title: "Lumière Fine Dining & Sommelier Cellar",
    copy: "An intimate evening sanctuary of seasonal tasting menus, warm bronze table lamps, and unhurried private dining hospitality.",
    image: "/images/elaris/facility-dining.webp",
    ctaLabel: "Explore Dining",
    ctaHref: "/facilities",
  },
  {
    index: "04",
    eyebrow: "Restoration",
    title: "The Obsidian Thermal Sanctuary",
    copy: "Mirror-still heated indoor thermal waters beneath warm architectural coves, offering year-round calm reserved exclusively for resident guests.",
    image: "/images/elaris/facility-spa-pool.webp",
    ctaLabel: "View Wellness",
    ctaHref: "/facilities",
  },
  {
    index: "05",
    eyebrow: "Intelligent Service",
    title: "Concierge AI Grounded in Real Inventory",
    copy: "Describe your ideal stay in English, Urdu, or Roman Urdu—or reserve in six effortless steps backed by live PostgreSQL availability and transparent pricing.",
    image: "/images/elaris/room-executive-suite.webp",
    ctaLabel: "Plan Your Escape",
    ctaHref: "/reserve",
  },
];

const EXTRA_FACILITIES = [
  { icon: Dumbbell, title: "Private Fitness Atelier", copy: "24-hour resident strength & cardio pavilion." },
  { icon: Building2, title: "Executive Skyline Lounge", copy: "Quiet upper-floor salon with private work suites." },
  { icon: Compass, title: "24-Hour Personal Concierge", copy: "Tailored itineraries, transfers, and in-stay care." },
  { icon: ShieldCheck, title: "Left-Behind Box Care", copy: "AI-assisted, privacy-safe recovery after checkout." },
];

type SuiteFilter = "all" | "couples" | "suites" | "family";

const SUITE_FILTERS: Array<{ id: SuiteFilter; label: string }> = [
  { id: "all", label: "All Collection" },
  { id: "couples", label: "King & Twin" },
  { id: "suites", label: "Skyline Suites" },
  { id: "family", label: "Family & Crown" },
];

function matchesSuiteFilter(room: RoomTypeRecord, filter: SuiteFilter): boolean {
  if (filter === "all") return true;
  if (filter === "couples") return room.id === "deluxe-king" || room.id === "deluxe-twin";
  if (filter === "suites") return room.id === "executive-suite" || room.id === "presidential-suite";
  return room.id === "premium-family-suite" || room.id === "presidential-suite";
}

export function HomeExperience({
  roomTypes,
  promotions,
  defaultCheckIn,
  defaultCheckOut,
}: HomeExperienceProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const heroSectionRef = useRef<HTMLElement>(null);
  const storyTriggerRef = useRef<HTMLDivElement>(null);
  const suitesGridRef = useRef<HTMLDivElement>(null);

  const [checkIn, setCheckIn] = useState(defaultCheckIn);
  const [checkOut, setCheckOut] = useState(defaultCheckOut);
  const [adults, setAdults] = useState("2");
  const [children, setChildren] = useState("0");
  const [roomTypeId, setRoomTypeId] = useState("");
  const [activeScene, setActiveScene] = useState(0);
  const [suiteFilter, setSuiteFilter] = useState<SuiteFilter>("all");
  const heroBgRef = useRef<HTMLDivElement>(null);

  const [mobileStoryRef] = useEmblaCarousel({ align: "start", dragFree: true });

  // Pause hero ambient Ken Burns via direct DOM class toggle (zero React re-renders!)
  useEffect(() => {
    const imgEl = heroBgRef.current?.querySelector("img");
    if (!imgEl) return;
    if (isSaveDataEnabled() || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      imgEl.classList.add("elaris-ambient-paused");
      return;
    }

    let inView = true;
    const syncPause = () => {
      imgEl.classList.toggle("elaris-ambient-paused", !inView || document.hidden);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting ?? true;
        syncPause();
      },
      { threshold: 0.05 },
    );

    if (heroSectionRef.current) observer.observe(heroSectionRef.current);
    document.addEventListener("visibilitychange", syncPause);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", syncPause);
    };
  }, []);

  // GSAP Opening Choreography (Desktop SplitText + ScrollTrigger; lightweight mobile hero settle, zero scroll-triggers on mobile!)
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const isDesktop = window.innerWidth >= 1024;
    if (!isDesktop) {
      // On mobile (< 1024px), keep native scrolling 100% free of ScrollTrigger overhead & run only one ultra-light hero fade
      const ctx = gsap.context(() => {
        gsap.from(".hero-stagger", {
          y: 10,
          opacity: 0,
          duration: 0.35,
          stagger: 0.04,
          ease: "power2.out",
          clearProps: "transform,opacity",
        });
      }, root);
      return () => ctx.revert();
    }

    const returningVisitor = (() => {
      try {
        const seen = sessionStorage.getItem("elaris_intro_seen") === "1";
        if (!seen) sessionStorage.setItem("elaris_intro_seen", "1");
        return seen;
      } catch {
        return false;
      }
    })();

    let splitInstance: SplitText | null = null;

    const ctx = gsap.context(() => {
      // 1. Outclass Non-Blocking Cinematic Hero Opening Sequence
      const heroHeading = root.querySelector<HTMLElement>("#elaris-hero-heading");
      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });

      if (returningVisitor) {
        // Fast, serene settle for returning session visitors (no repeated long intro)
        tl.from(".hero-stagger", {
          y: 12,
          opacity: 0,
          duration: 0.36,
          stagger: 0.04,
          clearProps: "transform,opacity",
        });
      } else {
        tl.from(".hero-monogram", {
          opacity: 0,
          scale: 0.9,
          duration: 0.5,
          clearProps: "transform,opacity",
        });

        tl.fromTo(
          ".hero-bg-image",
          { scale: 1.07 },
          { scale: 1.0, duration: 1.25, ease: "power2.out" },
          0,
        );

        if (heroHeading && isDesktop) {
          splitInstance = new SplitText(heroHeading, { type: "words" });
          tl.from(
            splitInstance.words,
            {
              yPercent: 45,
              opacity: 0,
              duration: 0.72,
              stagger: 0.08,
              clearProps: "transform,opacity",
            },
            0.12,
          );
        }

        tl.from(
          ".hero-stagger",
          {
            y: 20,
            opacity: 0,
            duration: 0.65,
            stagger: 0.09,
            clearProps: "transform,opacity",
          },
          0.24,
        );
      }

      // 2. Subtle Hero Parallax on Desktop Scroll
      if (isDesktop && heroSectionRef.current) {
        gsap.to(".hero-parallax-layer", {
          yPercent: 10,
          ease: "none",
          scrollTrigger: {
            trigger: heroSectionRef.current,
            start: "top top",
            end: "bottom top",
            scrub: true,
          },
        });
      }

      // 3. Desktop Scroll-Driven Multi-Scene Story Chapter
      if (isDesktop && storyTriggerRef.current) {
        ScrollTrigger.create({
          trigger: storyTriggerRef.current,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.35,
          onUpdate: (self) => {
            const idx = Math.min(
              STORY_SCENES.length - 1,
              Math.floor(self.progress * STORY_SCENES.length),
            );
            setActiveScene((prev) => (prev === idx ? prev : idx));
          },
        });
      }

      // 4. Lightweight Editorial Section Reveals
      gsap.utils.toArray<HTMLElement>(".reveal-section").forEach((section) => {
        gsap.from(section, {
          y: isDesktop ? 24 : 14,
          opacity: 0,
          duration: isDesktop ? 0.65 : 0.4,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: section,
            start: "top 86%",
            once: true,
          },
        });
      });
    }, root);

    return () => {
      splitInstance?.revert();
      ctx.revert();
    };
  }, []);

  // GSAP Flip Smooth Suite Category Reflow
  function handleFilterChange(nextFilter: SuiteFilter) {
    if (nextFilter === suiteFilter) return;
    const grid = suitesGridRef.current;
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!grid || reduced) {
      setSuiteFilter(nextFilter);
      return;
    }
    const state = Flip.getState(grid.querySelectorAll(".flip-suite-card"));
    setSuiteFilter(nextFilter);
    requestAnimationFrame(() => {
      Flip.from(state, {
        duration: 0.45,
        ease: "power2.out",
        absoluteOnLeave: false,
        simple: true,
        stagger: 0.04,
      });
    });
  }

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

  const filteredRooms = roomTypes.filter((rt) => matchesSuiteFilter(rt, suiteFilter));
  const lowestDemoNightly = roomTypes.reduce<number | null>((acc, r) => {
    if (r.weekdayNightlyMinor === null) return acc;
    return acc === null ? r.weekdayNightlyMinor : Math.min(acc, r.weekdayNightlyMinor);
  }, null);

  return (
    <div ref={rootRef}>
      {/* ====================================================================
          1. OUTCLASS CINEMATIC HERO — Tuned for 360px Mobile, 1366x768 Laptop & 1920px Desktop
          ==================================================================== */}
      <section
        ref={heroSectionRef}
        className="hotel-intro relative min-h-[56svh] sm:min-h-[84dvh] lg:min-h-[min(92dvh,800px)] flex items-center overflow-hidden bg-[#080808]"
        aria-labelledby="elaris-hero-heading"
      >
        <div ref={heroBgRef} className="hero-parallax-layer absolute inset-0">
          <Image
            src="/images/elaris/hero-lobby.webp"
            alt="Élaris Hotels grand obsidian and marble lobby with luminous crystal chandelier"
            fill
            priority
            sizes="100vw"
            className="hero-bg-image elaris-ambient-motion object-cover object-center"
          />
          {/* Left editorial obsidian veil preserving reference contrast while chandelier glows right */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(96deg, rgba(8,8,8,0.96) 0%, rgba(8,8,8,0.86) 34%, rgba(8,8,8,0.44) 60%, rgba(8,8,8,0.16) 100%)",
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-44"
            style={{
              background: "linear-gradient(to top, #080808 0%, rgba(8,8,8,0.58) 55%, transparent 100%)",
            }}
          />
        </div>

        <div className="elaris-container relative z-10 pt-28 pb-7 sm:pt-32 sm:pb-20">
          <div className="max-w-2xl space-y-3 sm:space-y-5">
            <div className="hero-monogram hidden sm:inline-flex items-center gap-3">
              <ElarisMonogram className="h-7 w-7 sm:h-8 sm:w-8" />
              <span className="text-[0.68rem] uppercase tracking-[0.28em] text-[#E8CF91]">
                Ultra-Luxury Hospitality · Intelligent Care
              </span>
            </div>

            <h1
              id="elaris-hero-heading"
              aria-label="Élaris Hotels"
              className="elaris-serif elaris-display-hero font-medium text-[#F8F4E9]"
            >
              Élaris Hotels
            </h1>

            <p className="hero-stagger elaris-serif elaris-display-tagline italic font-normal text-[#F0E6D2]">
              Every Stay, Extraordinary.
            </p>

            <p className="hero-stagger hidden sm:block text-sm sm:text-[1.03rem] leading-relaxed text-[#D8D1C3] max-w-lg font-light">
              An exclusive architectural sanctuary defined by obsidian calm, warm gold craftsmanship,
              transparent real-time reservations, and grounded AI guest service.
            </p>

            <div className="hero-stagger stay-actions pt-2 sm:pt-3 flex flex-wrap items-center gap-2 sm:gap-4">
              <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} transition={ELARIS_SPRINGS.button}>
                <Link href="/reserve" className="elaris-btn-gold group">
                  <span>Reserve Your Stay</span>
                  <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
                </Link>
              </motion.div>
              <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} transition={ELARIS_SPRINGS.button}>
                <Link href="/rooms" className="elaris-btn-outline">
                  Explore Suites
                </Link>
              </motion.div>
              <Link
                href="/offers"
                className="text-xs uppercase tracking-[0.18em] text-[#E8CF91] hover:text-[#D4AF37] hidden sm:inline-flex items-center gap-1.5 px-1 py-2 transition-colors"
              >
                <Tag size={13} className="text-[#D4AF37]" />
                <span>Unlock Exclusive Offers</span>
              </Link>
            </div>
          </div>

          <aside className="demo-entry" aria-label="Left-Behind Box evaluator demo">
            <div>
              <p className="demo-eyebrow"><Archive size={16} aria-hidden="true" /> Left-Behind Box · Evaluators</p>
              <p>Match a fictional report, review the evidence and make a staff decision in your own workspace.</p>
            </div>
            <Link href="/register" className="elaris-btn-outline">
              Try Lost &amp; Found Demo <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </aside>
        </div>
      </section>

      {/* ====================================================================
          2. MINIMALIST FLOATING RESERVATION WIDGET (Fits Comfortably on 1366x768)
          ==================================================================== */}
      <section className="relative z-20 sm:-mt-12 pb-14 sm:pb-16" aria-label="Search room availability">
        <div className="elaris-container">
          <form
            onSubmit={handleAvailabilitySubmit}
            className="rounded-md border border-[#D4AF37]/32 bg-[#111110]/98 lg:bg-[#111110]/95 lg:backdrop-blur-md p-4 sm:p-6 shadow-[0_24px_60px_rgba(0,0,0,0.68)]"
          >
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-12 items-end">
              <div className="lg:col-span-2">
                <label htmlFor="home-checkin" className="block text-[0.68rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-1.5">
                  Check-in
                </label>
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

              <div className="lg:col-span-2">
                <label htmlFor="home-checkout" className="block text-[0.68rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-1.5">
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

              <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-3">
                <div>
                  <label htmlFor="home-adults" className="block text-[0.68rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-1.5">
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
                <div>
                  <label htmlFor="home-children" className="block text-[0.68rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-1.5">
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
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="home-roomtype" className="block text-[0.68rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-1.5">
                  Suite Category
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

              <div className="sm:col-span-2 lg:col-span-3">
                <button type="submit" className="elaris-btn-gold w-full whitespace-nowrap text-sm">
                  <Search size={16} />
                  <span>Explore Available Rooms</span>
                </button>
              </div>
            </div>

            <div className="mt-3.5 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#A89F8E]">
              <span className="inline-flex items-center gap-2">
                <Calendar size={14} className="text-[#D4AF37] shrink-0" />
                <span>
                  Live PostgreSQL availability
                  {lowestDemoNightly !== null ? ` · Demo rates from ${formatMoney(lowestDemoNightly, "PKR")}/night` : ""}
                </span>
              </span>
              <Link
                href="/reserve?mode=ai"
                className="inline-flex items-center gap-1.5 text-[#E8CF91] hover:text-[#D4AF37] font-medium transition-colors"
              >
                <Sparkles size={14} />
                Ask the AI Reservation Concierge →
              </Link>
            </div>
          </form>
        </div>
      </section>

      {/* ====================================================================
          3. SCROLL-DRIVEN ARCHITECTURAL STORY PROGRESSION
             Desktop: Selective Pinned Crossfading Scene Chapter (GSAP ScrollTrigger)
             Mobile: Compact Swipeable Embla Editorial Deck (Native Touch, Zero Scroll-Jacking)
          ==================================================================== */}
      <section className="bg-[#090908] border-y border-[#D4AF37]/15" aria-labelledby="story-chapter-heading">
        {/* Desktop Pinned Editorial Story */}
        <div ref={storyTriggerRef} className="hidden lg:block relative h-[280vh]">
          <div className="sticky top-0 h-[100dvh] flex items-center overflow-hidden">
            {/* Crossfading Full-Bleed Architectural Scenes */}
            {STORY_SCENES.map((scene, idx) => (
              <div
                key={scene.index}
                className="absolute inset-0 transition-opacity duration-700 ease-out"
                style={{ opacity: activeScene === idx ? 1 : 0, pointerEvents: activeScene === idx ? "auto" : "none" }}
                aria-hidden={activeScene !== idx}
              >
                <Image
                  src={scene.image}
                  alt={scene.title}
                  fill
                  sizes="100vw"
                  className="object-cover transition-transform duration-1000 ease-out"
                  style={{ transform: activeScene === idx ? "scale(1.0)" : "scale(1.06)" }}
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(100deg, rgba(8,8,8,0.94) 0%, rgba(8,8,8,0.82) 38%, rgba(8,8,8,0.34) 72%, rgba(8,8,8,0.22) 100%)",
                  }}
                />
              </div>
            ))}

            <div className="elaris-container relative z-10 grid grid-cols-12 gap-10 items-center">
              <div className="col-span-7 space-y-5">
                <p className="elaris-eyebrow">
                  {STORY_SCENES[activeScene].index} · {STORY_SCENES[activeScene].eyebrow}
                </p>
                <h2
                  id="story-chapter-heading"
                  className="elaris-serif text-5xl xl:text-6xl font-medium text-[#F8F4E9] leading-[1.06]"
                >
                  {STORY_SCENES[activeScene].title}
                </h2>
                <p className="text-base text-[#D8D1C3] leading-relaxed max-w-xl">
                  {STORY_SCENES[activeScene].copy}
                </p>
                <div className="pt-2 flex items-center gap-4">
                  <Link href={STORY_SCENES[activeScene].ctaHref} className="elaris-btn-gold">
                    <span>{STORY_SCENES[activeScene].ctaLabel}</span>
                    <ArrowRight size={15} />
                  </Link>
                  <span className="text-[0.7rem] uppercase tracking-[0.2em] text-[#A89F8E]">
                    Illustrative Hospitality Showcase
                  </span>
                </div>
              </div>

              {/* Interactive Scene Progress Selector */}
              <div className="col-span-5 flex justify-end">
                <div className="w-72 rounded-md border border-[#D4AF37]/25 bg-[#0B0B0A]/80 backdrop-blur-md p-4 space-y-1.5">
                  <p className="text-[0.65rem] uppercase tracking-[0.24em] text-[#C9A96E] px-2 pb-1">
                    Scroll Story · 0{activeScene + 1} / 0{STORY_SCENES.length}
                  </p>
                  {STORY_SCENES.map((scene, idx) => (
                    <button
                      key={scene.index}
                      type="button"
                      onClick={() => setActiveScene(idx)}
                      className={`w-full text-left rounded px-3 py-2.5 text-xs transition-all flex items-center justify-between gap-2 ${
                        activeScene === idx
                          ? "bg-[#D4AF37]/18 text-[#F8F4E9] border border-[#D4AF37]/45"
                          : "text-[#A89F8E] hover:text-[#F8F4E9] hover:bg-white/5 border border-transparent"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="elaris-serif text-sm text-[#D4AF37]">{scene.index}</span>
                        <span className="font-medium">{scene.eyebrow}</span>
                      </span>
                      {activeScene === idx && <span className="h-1.5 w-1.5 rounded-full bg-[#D4AF37]" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile / Tablet Compact Swipeable Editorial Story */}
        <div className="lg:hidden py-12">
          <div className="elaris-container mb-5 space-y-2">
            <p className="elaris-eyebrow">The Élaris Journey</p>
            <h2 className="elaris-serif elaris-heading-section font-medium text-[#F8F4E9]">
              Five Chapters of Quiet Luxury
            </h2>
            <p className="text-xs text-[#A89F8E]">Swipe to explore our arrival gallery, suites, dining, and thermal sanctuary.</p>
          </div>
          <div ref={mobileStoryRef} className="overflow-hidden pl-4 sm:pl-6">
            <div className="flex gap-3.5 pr-4">
              {STORY_SCENES.map((scene) => (
                <article
                  key={scene.index}
                  className="flex-[0_0_82%] sm:flex-[0_0_54%] elaris-card overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-[16/10]">
                    <Image src={scene.image} alt={scene.title} fill sizes="82vw" className="object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0D] via-transparent to-transparent" />
                    <span className="absolute top-3 left-3 rounded bg-[#0D0D0D]/80 border border-[#D4AF37]/35 px-2 py-0.5 text-[0.65rem] uppercase tracking-[0.2em] text-[#E8CF91]">
                      {scene.index} · {scene.eyebrow}
                    </span>
                  </div>
                  <div className="p-4 flex flex-col flex-1 space-y-2">
                    <h3 className="elaris-serif text-xl text-[#F8F4E9]">{scene.title}</h3>
                    <p className="text-xs text-[#A89F8E] leading-relaxed">{scene.copy}</p>
                    <Link
                      href={scene.ctaHref}
                      className="mt-auto pt-2 text-xs font-medium text-[#E8CF91] inline-flex items-center gap-1"
                    >
                      {scene.ctaLabel} <ArrowRight size={13} />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          4. FEATURED SUITES WITH GSAP FLIP FILTER & DEMONSTRATION RATES
          ==================================================================== */}
      <section className="reveal-section py-14 sm:py-20 lg:py-24 bg-[#0B0B0B]" aria-labelledby="suites-heading">
        <div className="elaris-container">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8">
            <div className="space-y-2.5">
              <p className="elaris-eyebrow">Accommodations</p>
              <h2 id="suites-heading" className="elaris-serif elaris-heading-section font-medium text-[#F8F4E9]">
                Rooms &amp; Private Suites
              </h2>
              <p className="text-[#A89F8E] max-w-xl text-sm">
                Transparent demonstration rates in PKR with live inventory verification and eligible welcome savings.
              </p>
            </div>
            <Link href="/rooms" className="elaris-btn-outline self-start md:self-auto text-xs sm:text-sm">
              View All {roomTypes.length} Categories <ArrowRight size={15} />
            </Link>
          </div>

          {/* GSAP Flip Filter Pills */}
          <div className="flex flex-wrap gap-2 mb-8" role="group" aria-label="Filter suite categories">
            {SUITE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => handleFilterChange(f.id)}
                className={`min-h-[38px] rounded-full px-4 py-1.5 text-xs font-medium tracking-wide transition-colors ${
                  suiteFilter === f.id
                    ? "bg-[#D4AF37] text-[#0D0D0D]"
                    : "border border-white/15 bg-[#121211] text-[#D8D1C3] hover:border-[#D4AF37]/50 hover:text-[#E8CF91]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div ref={suitesGridRef} className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filteredRooms.map((room) => (
              <motion.article
                key={room.id}
                whileHover={{ y: -4 }}
                transition={ELARIS_SPRINGS.card}
                className="flip-suite-card elaris-card elaris-card-hover group overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-[#141414]">
                  <Image
                    src={room.heroImage}
                    alt={room.name}
                    fill
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                    className="elaris-img-zoom object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0D]/85 via-transparent to-transparent" />
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    <span className="text-[0.65rem] uppercase tracking-[0.18em] text-[#E8CF91] bg-[#0D0D0D]/85 border border-[#D4AF37]/40 px-2.5 py-1 rounded">
                      {room.sizeSqm} m²
                    </span>
                    <span className="text-[0.65rem] uppercase tracking-[0.14em] text-[#0D0D0D] bg-[#E8CF91] px-2 py-0.5 rounded font-semibold">
                      WELCOME10 Eligible
                    </span>
                  </div>
                  {room.weekdayNightlyMinor !== null && (
                    <div className="absolute bottom-3 left-3.5 right-3.5 flex items-baseline justify-between">
                      <div>
                        <span className="text-[0.62rem] uppercase tracking-[0.18em] text-[#C9A96E] block">
                          Demo Rate From
                        </span>
                        <span className="elaris-serif text-xl sm:text-2xl text-[#F8F4E9] font-medium">
                          {formatMoney(room.weekdayNightlyMinor, room.currency)}
                          <span className="text-xs font-sans text-[#A89F8E]"> / night</span>
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-5 sm:p-6 flex flex-col flex-1">
                  <p className="text-[0.7rem] uppercase tracking-[0.18em] text-[#C9A96E]">{room.subtitle}</p>
                  <h3 className="elaris-serif text-2xl font-medium text-[#F8F4E9] mt-0.5">{room.name}</h3>
                  <p className="text-xs sm:text-sm text-[#A89F8E] mt-2 leading-relaxed line-clamp-2">{room.description}</p>

                  <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#D8D1C3]">
                    <span className="inline-flex items-center gap-1.5">
                      <BedDouble size={13} className="text-[#D4AF37]" /> {room.bedConfiguration}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Users size={13} className="text-[#D4AF37]" /> Up to {room.maxOccupancy}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Maximize2 size={13} className="text-[#D4AF37]" /> {room.reservableRooms} open
                    </span>
                  </div>

                  <div className="mt-5 pt-1 flex items-center justify-between gap-3">
                    <Link
                      href={`/rooms/${room.slug}`}
                      className="text-xs sm:text-sm font-medium text-[#E8CF91] hover:text-[#D4AF37] inline-flex items-center gap-1.5 transition-colors"
                    >
                      Discover Suite <ArrowRight size={14} />
                    </Link>
                    <Link
                      href={`/reserve?roomTypeId=${room.id}&checkIn=${defaultCheckIn}&checkOut=${defaultCheckOut}`}
                      className="text-[0.7rem] uppercase tracking-[0.16em] border border-[#D4AF37]/45 px-3 py-2 rounded text-[#F8F4E9] hover:border-[#D4AF37] hover:bg-[#D4AF37]/12 transition-colors"
                    >
                      Plan Stay
                    </Link>
                  </div>
                </div>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      {/* ====================================================================
          5. CURATED EXCLUSIVE OFFERS SHOWCASE (Database-Backed Demo Offers)
          ==================================================================== */}
      {promotions.length > 0 && (
        <section className="reveal-section py-14 sm:py-20 bg-[#080808] border-y border-[#D4AF37]/15" aria-labelledby="offers-heading">
          <div className="elaris-container">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-10">
              <div className="space-y-2">
                <p className="elaris-eyebrow">Exclusive Privileges · Demonstration Offers</p>
                <h2 id="offers-heading" className="elaris-serif elaris-heading-section font-medium text-[#F8F4E9]">
                  Curated Stay Benefits
                </h2>
                <p className="text-xs sm:text-sm text-[#A89F8E] max-w-xl">
                  Server-validated promotional privileges clearly marked as demonstration campaigns—never hidden fees or fabricated urgency.
                </p>
              </div>
              <Link href="/offers" className="elaris-btn-outline self-start md:self-auto text-xs sm:text-sm">
                View All Offers &amp; Terms <ArrowRight size={15} />
              </Link>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {promotions.map((promo) => (
                <div
                  key={promo.id}
                  className="elaris-card elaris-card-hover border-[#D4AF37]/28 p-6 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-2.5 py-1 text-[0.68rem] uppercase tracking-[0.14em] text-[#E8CF91]">
                        {promo.badgeLabel}
                      </span>
                      <span className="font-mono text-xs text-[#C9A96E]">{promo.code}</span>
                    </div>
                    <h3 className="elaris-serif text-2xl text-[#F8F4E9]">{promo.name}</h3>
                    <p className="text-xs sm:text-sm text-[#D8D1C3] leading-relaxed">{promo.tagline}</p>
                    <p className="text-[0.72rem] text-[#A89F8E] leading-relaxed">{promo.termsSummary}</p>
                  </div>
                  <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                    <Link
                      href={`/reserve?promo=${encodeURIComponent(promo.code)}`}
                      className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E8CF91] hover:text-[#D4AF37] inline-flex items-center gap-1.5"
                    >
                      Unlock Offer <ArrowRight size={13} />
                    </Link>
                    <Link href="/offers" className="text-[0.72rem] text-[#A89F8E] hover:text-[#F8F4E9]">
                      Eligibility
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ====================================================================
          6. AI HOSPITALITY SECTION — Grounded Level 3 Concierge + Dynamic Pricing
          ==================================================================== */}
      <section className="reveal-section py-14 sm:py-20 lg:py-24 bg-[#0B0B0B]" aria-labelledby="ai-concierge-heading">
        <div className="elaris-container">
          <div className="grid gap-10 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-4">
              <p className="elaris-eyebrow">Intelligent Hospitality</p>
              <h2 id="ai-concierge-heading" className="elaris-serif elaris-heading-section font-medium text-[#F8F4E9]">
                Describe Your Escape. <span className="italic text-[#E8CF91]">Priced &amp; Verified Live.</span>
              </h2>
              <p className="text-[#D8D1C3] leading-relaxed text-sm sm:text-base">
                Speak naturally in English, Urdu, or Roman Urdu—including flexible travel dates or welcome offer requests.
                Our Gemini concierge verifies live PostgreSQL availability, attaches authoritative night-by-night rates,
                and passes your selected suite cleanly into our six-step guided checkout.
              </p>

              <ul className="space-y-2.5 text-xs sm:text-sm text-[#D8D1C3] pt-1">
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#D4AF37] shrink-0" />
                  <span>Authoritative prices &amp; offers are always calculated deterministically by PostgreSQL—never guessed by AI.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#D4AF37] shrink-0" />
                  <span>Temporary checkout holds prevent double booking while you review benefits and hosted sandbox payment.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#D4AF37] shrink-0" />
                  <span>Zero payment credentials ever reach Gemini or browser storage.</span>
                </li>
              </ul>

              <div className="pt-3 flex flex-wrap gap-3">
                <Link href="/reserve?mode=ai" className="elaris-btn-gold text-sm">
                  <Sparkles size={15} />
                  Plan with AI Concierge
                </Link>
                <Link href="/reserve" className="elaris-btn-outline text-sm">
                  Guided 6-Step Booking
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="elaris-card p-5 sm:p-7 border-[#D4AF37]/30 space-y-4">
                <div className="flex items-center justify-between text-[0.7rem] uppercase tracking-[0.18em] text-[#C9A96E]">
                  <span>Sample Concierge Request</span>
                  <span className="text-[#5FB889]">SQL + Pricing Grounded</span>
                </div>

                <div className="rounded bg-[#0B0B0B] border border-white/10 p-4 text-xs sm:text-sm italic text-[#F8F4E9]">
                  “I want to stay for three quiet nights on a high floor next month and apply any eligible extended-stay or welcome offer.”
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[0.72rem]">
                  {["3 Nights", "High Floor", "Quiet Wing", "Live SQL Check", "STAY3SAVE12 / WELCOME10", "Demo Rate Verified"].map((tag) => (
                    <span
                      key={tag}
                      className="rounded border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-2.5 py-1.5 text-center text-[#E8CF91]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="rounded bg-[#141413] border border-[#D4AF37]/25 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="elaris-serif text-xl text-[#F8F4E9]">Suite 501 · Executive Suite</strong>
                    <span className="text-[0.7rem] font-semibold text-[#0D0D0D] bg-[#D4AF37] px-2.5 py-0.5 rounded">
                      Floor 5 · Skyline Wing
                    </span>
                  </div>
                  <p className="text-xs text-[#A89F8E] leading-relaxed">
                    Verified open in PostgreSQL · Eligible for 12% Extended Stay demonstration privilege · Instant digital reservation pass issued upon confirmation.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          7. FACILITIES & EXPERIENCES SUMMARY
          ==================================================================== */}
      <section className="reveal-section py-14 sm:py-20 bg-[#080808] border-t border-white/10" aria-labelledby="facilities-heading">
        <div className="elaris-container">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-9">
            <div className="space-y-2">
              <p className="elaris-eyebrow">Curated Experiences</p>
              <h2 id="facilities-heading" className="elaris-serif elaris-heading-section font-medium text-[#F8F4E9]">
                Dining, Wellness &amp; Serenity
              </h2>
            </div>
            <Link href="/facilities" className="elaris-btn-outline self-start md:self-auto text-xs sm:text-sm">
              Explore Facilities <ArrowRight size={15} />
            </Link>
          </div>

          <div className="grid gap-5 lg:grid-cols-2 mb-6">
            {[
              {
                title: "Lumière Fine Dining",
                subtitle: "Seasonal Gastronomy & Sommelier Cellar",
                description:
                  "Candlelit architectural dining in black marble and brushed brass with chef-curated evening tasting menus.",
                image: "/images/elaris/facility-dining.webp",
                icon: UtensilsCrossed,
              },
              {
                title: "Obsidian Thermal Sanctuary",
                subtitle: "Heated Indoor Pool & Wellness Spa",
                description:
                  "Mirror-still heated indoor waters framed by dark slate columns and restorative steam suites.",
                image: "/images/elaris/facility-spa-pool.webp",
                icon: Waves,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.title} className="elaris-card elaris-card-hover group overflow-hidden">
                  <div className="relative aspect-[16/9] overflow-hidden">
                    <Image src={item.image} alt={item.title} fill sizes="(max-width: 1024px) 100vw, 50vw" className="elaris-img-zoom object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0B] via-[#0B0B0B]/20 to-transparent" />
                  </div>
                  <div className="p-5 sm:p-6 space-y-2">
                    <div className="inline-flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.2em] text-[#C9A96E]">
                      <Icon size={14} className="text-[#D4AF37]" />
                      {item.subtitle}
                    </div>
                    <h3 className="elaris-serif text-2xl sm:text-3xl font-medium text-[#F8F4E9]">{item.title}</h3>
                    <p className="text-xs sm:text-sm text-[#A89F8E] leading-relaxed">{item.description}</p>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {EXTRA_FACILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="elaris-card p-4 sm:p-5 space-y-2">
                  <Icon size={18} className="text-[#D4AF37]" />
                  <h3 className="elaris-serif text-xl text-[#F8F4E9]">{item.title}</h3>
                  <p className="text-xs leading-relaxed text-[#A89F8E]">{item.copy}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====================================================================
          8. LEFT-BEHIND BOX — "Your Belongings. Our Responsibility."
          ==================================================================== */}
      <section className="reveal-section py-14 sm:py-20 bg-[#0B0B0B] border-t border-[#D4AF37]/20" aria-labelledby="lbb-heading">
        <div className="elaris-container">
          <div className="elaris-card border-[#D4AF37]/30 p-6 sm:p-10 lg:p-12 grid gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-4">
              <p className="elaris-eyebrow">Élaris Guest Care · Left-Behind Box</p>
              <h2 id="lbb-heading" className="elaris-serif elaris-heading-section font-medium text-[#F8F4E9]">
                Your Belongings. <span className="italic text-[#E8CF91]">Our Responsibility.</span>
              </h2>
              <p className="text-xs sm:text-sm md:text-base text-[#D8D1C3] leading-relaxed max-w-2xl">
                True hospitality extends beyond checkout. Left-Behind Box connects your verified Front Desk check-in
                and checkout stay records with grounded Level 3 semantic AI so everyday descriptions—in English, Urdu,
                or Roman Urdu—are matched privately against housekeeping custody logs.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <Link href="/lost-and-found" className="elaris-btn-gold text-sm">
                  Report a Forgotten Item <ArrowRight size={15} />
                </Link>
                <Link href="/report/status" className="elaris-btn-outline text-sm">
                  Check Recovery Status
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 grid gap-3">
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
                <div key={card.step} className="rounded border border-white/10 bg-[#0D0D0D]/80 p-4 flex gap-3.5">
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
