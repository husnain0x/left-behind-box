"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  CalendarCheck,
  ChevronDown,
  LogOut,
  Menu,
  Sparkles,
  Tag,
  UserRound,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ElarisBrandWordmark } from "@/components/elaris/brand-mark";
import { ELARIS_SPRINGS } from "@/lib/motion/springs";

interface NavGuest {
  id: string;
  name: string;
  email: string;
}

const PRIMARY_NAV = [
  { label: "Home", href: "/" },
  { label: "Rooms", href: "/rooms" },
  { label: "Offers", href: "/offers" },
  { label: "Facilities", href: "/facilities" },
  { label: "Lost & Found", href: "/lost-and-found" },
];

const DISCOVER_ITEMS = [
  { label: "Try Lost & Found Demo", href: "/register", desc: "Evaluator workspace with fictional records" },
  { label: "AI Reservation Concierge", href: "/reserve?mode=ai", desc: "Describe your stay in English, Urdu, or Roman Urdu" },
  { label: "About Élaris Hotels", href: "/about", desc: "Architectural heritage, quiet luxury, and intelligent care" },
  { label: "Concierge & Contact", href: "/contact", desc: "24-hour guest services and arrival assistance" },
  { label: "Privacy & Payment Security", href: "/privacy", desc: "Zero raw card storage and grounded AI privacy" },
];

export function ElarisHeader({ guest }: { guest: NavGuest | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const menuButton = useRef<HTMLButtonElement>(null);
  const reduceMotion = useReducedMotion();
  const isHome = pathname === "/";
  const showAnnouncement = !bannerDismissed && !scrolled && !pathname.startsWith("/guest");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDiscoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (menuButton.current?.getAttribute("aria-expanded") === "true") menuButton.current.focus();
        setDiscoverOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  async function handleGuestSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/guest-auth/sign-out", { method: "POST" });
      setMobileOpen(false);
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const solidHeader = scrolled || !isHome || mobileOpen;

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      {/* Slim Luxury Promotional Announcement Bar (collapses smoothly on scroll) */}
      <AnimatePresence initial={false}>
        {showAnnouncement && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden border-b border-[#D4AF37]/20 bg-[#0A0A09]/95 backdrop-blur-md"
          >
            <div className="elaris-container flex min-h-[34px] items-center justify-between gap-2 py-1 text-[0.72rem] text-[#D8D1C3]">
              <Link
                href="/offers"
                className="flex items-center gap-2 truncate hover:text-[#E8CF91] transition-colors"
              >
                <Tag size={12} className="text-[#D4AF37] shrink-0" />
                <span className="sm:hidden truncate">
                  <strong className="font-medium text-[#E8CF91]">WELCOME10 (Demo):</strong> 10% off first eligible stay →
                </span>
                <span className="hidden sm:inline truncate">
                  <strong className="font-medium text-[#E8CF91]">Welcome Privilege (Demo):</strong>{" "}
                  Join Élaris and enjoy 10% off your first eligible stay with code <span className="font-mono text-[#F8F4E9]">WELCOME10</span>
                </span>
                <span className="hidden sm:inline text-[#D4AF37] shrink-0">Explore Offers →</span>
              </Link>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                aria-label="Dismiss announcement"
                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#A89F8E] hover:text-[#F8F4E9] shrink-0"
              >
                <X size={13} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Intelligent Navigation Bar */}
      <div
        className={`transition-all duration-300 ${
          solidHeader
            ? "bg-[#0B0B0B]/98 lg:bg-[#0B0B0B]/94 lg:backdrop-blur-md border-b border-[#D4AF37]/20 shadow-[0_12px_40px_rgba(0,0,0,0.58)]"
            : "bg-gradient-to-b from-[#080808]/90 via-[#080808]/55 to-transparent border-b border-transparent"
        }`}
      >
        <div className="elaris-container flex h-[60px] lg:h-[72px] items-center justify-between gap-3">
          <ElarisBrandWordmark href="/" />

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-6" aria-label="Primary hotel navigation">
            {PRIMARY_NAV.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="elaris-nav-link"
                  data-active={active ? "true" : undefined}
                >
                  {item.label}
                </Link>
              );
            })}

            {/* Refined Discover Dropdown */}
            <div ref={dropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setDiscoverOpen((v) => !v)}
                aria-expanded={discoverOpen}
                aria-haspopup="menu"
                className="elaris-nav-link gap-1"
                data-active={pathname === "/about" || pathname === "/contact" ? "true" : undefined}
              >
                <span>Discover</span>
                <ChevronDown
                  size={14}
                  className={`transition-transform duration-200 ${discoverOpen ? "rotate-180 text-[#D4AF37]" : ""}`}
                />
              </button>

              <AnimatePresence>
                {discoverOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={ELARIS_SPRINGS.modal}
                    role="menu"
                    className="absolute right-0 mt-2 w-80 rounded-md border border-[#D4AF37]/30 bg-[#10100F]/98 p-2 shadow-[0_24px_64px_rgba(0,0,0,0.75)] backdrop-blur-xl"
                  >
                    {DISCOVER_ITEMS.map((sub) => (
                      <Link
                        key={sub.href}
                        href={sub.href}
                        role="menuitem"
                        onClick={() => setDiscoverOpen(false)}
                        className="block rounded px-3.5 py-2.5 hover:bg-[#D4AF37]/10 transition-colors"
                      >
                        <p className="text-sm font-medium text-[#F8F4E9]">{sub.label}</p>
                        <p className="text-[0.72rem] text-[#A89F8E] mt-0.5">{sub.desc}</p>
                      </Link>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </nav>

          {/* Desktop Action Cluster */}
          <div className="hidden lg:flex items-center gap-2.5">
            <Link
              href="/reserve"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/45 bg-[#151411]/85 px-4 py-2 text-xs font-medium text-[#E8CF91] hover:border-[#D4AF37] hover:bg-[#D4AF37]/15 transition-colors"
            >
              <Sparkles size={13} className="text-[#D4AF37]" />
              Reserve
            </Link>

            {guest ? (
              <>
                <Link
                  href="/guest"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#151412]/90 px-3.5 py-2 text-xs font-medium text-[#F8F4E9] hover:border-[#D4AF37] hover:text-[#E8CF91] transition-colors"
                >
                  <UserRound size={14} className="text-[#D4AF37]" />
                  <span className="max-w-[110px] truncate">{guest.name}</span>
                </Link>
                <Link href="/guest/bookings" className="elaris-btn-pill-gold">
                  <CalendarCheck size={14} />
                  My Stays
                </Link>
                <button
                  type="button"
                  onClick={handleGuestSignOut}
                  disabled={signingOut}
                  aria-label="Sign out of guest account"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#F8F4E9]/20 text-[#D8D1C3] hover:border-[#D4AF37] hover:text-[#E8CF91] transition-colors"
                >
                  <LogOut size={14} />
                </button>
              </>
            ) : (
              <Link href="/guest/login" className="elaris-btn-pill-gold">
                Sign In
              </Link>
            )}
          </div>

          {/* Compact Mobile Controls (minimal height, clear 44px touch targets) */}
          <div className="flex lg:hidden items-center gap-2">
            <Link
              href="/reserve"
              className="inline-flex min-h-[36px] items-center rounded-full bg-[#D4AF37] px-3.5 text-xs font-semibold text-[#0D0D0D]"
            >
              Reserve
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              ref={menuButton}
              aria-controls={mobileOpen ? "hotel-navigation" : undefined}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#121212]/85 text-[#F8F4E9]"
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? "Close menu" : "Open navigation menu"}
            >
              {mobileOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>
      </div>

      {/* Spring-Animated Luxury Mobile Menu Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            id="hotel-navigation"
            initial={reduceMotion ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={reduceMotion ? { duration: 0 } : ELARIS_SPRINGS.modal}
            className="lg:hidden max-h-[calc(100dvh-116px)] overscroll-contain overflow-y-auto border-t border-[#D4AF37]/25 bg-[#0A0A0A]/98 backdrop-blur-xl shadow-2xl"
          >
            <div className="elaris-container py-4 flex flex-col gap-1.5">
              {[
                { label: "Try Lost & Found Demo", href: "/register" },
                { label: "Staff & evaluator sign in", href: "/login" },
                ...PRIMARY_NAV,
                { label: "AI Reservation Concierge", href: "/reserve?mode=ai" },
                { label: "About Élaris", href: "/about" },
                { label: "Contact", href: "/contact" },
              ].map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href.split("?")[0]);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={`min-h-[44px] flex items-center justify-between px-3.5 rounded-md text-sm font-medium transition-colors ${
                      active
                        ? "bg-[#D4AF37]/15 text-[#E8CF91] border border-[#D4AF37]/35"
                        : "text-[#F8F4E9]/90 hover:bg-white/5"
                    }`}
                  >
                    <span>{item.label}</span>
                  </Link>
                );
              })}

              <div className="mt-3 pt-3.5 border-t border-white/10 grid grid-cols-2 gap-2.5">
                {guest ? (
                  <>
                    <Link
                      href="/guest"
                      onClick={() => setMobileOpen(false)}
                      className="elaris-btn-gold text-xs col-span-2"
                    >
                      Guest Portal ({guest.name})
                    </Link>
                    <Link
                      href="/guest/bookings"
                      onClick={() => setMobileOpen(false)}
                      className="elaris-btn-outline text-xs"
                    >
                      My Bookings
                    </Link>
                    <button
                      type="button"
                      onClick={handleGuestSignOut}
                      disabled={signingOut}
                      className="elaris-btn-outline text-xs"
                    >
                      Sign Out
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/guest/login"
                      onClick={() => setMobileOpen(false)}
                      className="elaris-btn-gold text-xs"
                    >
                      Guest Sign In
                    </Link>
                    <Link
                      href="/guest/register"
                      onClick={() => setMobileOpen(false)}
                      className="elaris-btn-outline text-xs"
                    >
                      Join · 10% Off
                    </Link>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
