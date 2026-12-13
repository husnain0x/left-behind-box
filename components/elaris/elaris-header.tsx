"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarCheck, LogOut, Menu, UserRound, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { ElarisBrandWordmark } from "@/components/elaris/brand-mark";

interface NavGuest {
  id: string;
  name: string;
  email: string;
}

const NAV_ITEMS = [
  { label: "Home", href: "/" },
  { label: "Rooms", href: "/rooms" },
  { label: "Facilities", href: "/facilities" },
  { label: "Reserve", href: "/reserve" },
  { label: "Lost & Found", href: "/lost-and-found" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
];

export function ElarisHeader({ guest }: { guest: NavGuest | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const isHome = pathname === "/";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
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
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        solidHeader
          ? "bg-[#0B0B0B]/95 backdrop-blur-md border-b border-[#D4AF37]/20 shadow-[0_12px_40px_rgba(0,0,0,0.55)]"
          : "bg-gradient-to-b from-[#080808]/90 via-[#080808]/55 to-transparent border-b border-transparent"
      }`}
    >
      <div className="elaris-container flex h-[78px] items-center justify-between gap-4">
        <ElarisBrandWordmark href="/" />

        <nav className="hidden lg:flex items-center gap-7" aria-label="Primary hotel navigation">
          {NAV_ITEMS.map((item) => {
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
        </nav>

        <div className="hidden lg:flex items-center gap-3">
          {guest ? (
            <>
              <Link
                href="/guest"
                className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/40 bg-[#151412]/90 px-4 py-2 text-xs font-medium text-[#F8F4E9] hover:border-[#D4AF37] hover:text-[#E8CF91] transition-colors"
              >
                <UserRound size={15} className="text-[#D4AF37]" />
                <span className="max-w-[130px] truncate">{guest.name}</span>
              </Link>
              <Link href="/guest/bookings" className="elaris-btn-pill-gold">
                <CalendarCheck size={15} />
                My Bookings
              </Link>
              <button
                type="button"
                onClick={handleGuestSignOut}
                disabled={signingOut}
                aria-label="Sign out of guest account"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#F8F4E9]/20 text-[#D8D1C3] hover:border-[#D4AF37] hover:text-[#E8CF91] transition-colors"
              >
                <LogOut size={15} />
              </button>
            </>
          ) : (
            <Link href="/guest/login" className="elaris-btn-pill-gold">
              Sign In
            </Link>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#121212]/80 text-[#F8F4E9]"
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close menu" : "Open navigation menu"}
        >
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="lg:hidden overflow-hidden border-t border-[#D4AF37]/20 bg-[#0B0B0B]"
          >
            <div className="elaris-container py-5 flex flex-col gap-2">
              {NAV_ITEMS.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`py-2.5 px-3 rounded-md text-sm font-medium transition-colors ${
                      active
                        ? "bg-[#D4AF37]/15 text-[#E8CF91] border border-[#D4AF37]/35"
                        : "text-[#F8F4E9]/90 hover:bg-white/5"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              <div className="mt-3 pt-4 border-t border-white/10 flex flex-col gap-2.5">
                {guest ? (
                  <>
                    <Link
                      href="/guest"
                      onClick={() => setMobileOpen(false)}
                      className="elaris-btn-gold w-full"
                    >
                      Guest Portal ({guest.name})
                    </Link>
                    <button
                      type="button"
                      onClick={handleGuestSignOut}
                      disabled={signingOut}
                      className="elaris-btn-outline w-full"
                    >
                      Sign Out
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/guest/login"
                      onClick={() => setMobileOpen(false)}
                      className="elaris-btn-gold w-full"
                    >
                      Guest Sign In
                    </Link>
                    <Link
                      href="/guest/register"
                      onClick={() => setMobileOpen(false)}
                      className="elaris-btn-outline w-full"
                    >
                      Create Guest Account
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
