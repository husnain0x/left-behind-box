"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CalendarCheck,
  LayoutDashboard,
  ShieldCheck,
  Sparkles,
  UserCog,
} from "lucide-react";

const TABS = [
  { href: "/guest", label: "Overview", icon: LayoutDashboard },
  { href: "/guest/bookings", label: "My Bookings & Stays", icon: CalendarCheck },
  { href: "/guest/ai", label: "AI Reservation", icon: Sparkles },
  { href: "/guest/lost-and-found", label: "Lost & Found", icon: ShieldCheck },
  { href: "/guest/notifications", label: "Notifications", icon: Bell },
  { href: "/guest/profile", label: "Profile & Settings", icon: UserCog },
];

export function GuestPortalNav({
  guestName,
  guestEmail,
  unreadNotifications = 0,
}: {
  guestName: string;
  guestEmail: string;
  unreadNotifications?: number;
}) {
  const pathname = usePathname();

  return (
    <div className="border-b border-[#D4AF37]/20 bg-[#0A0A0A]">
      <div className="elaris-container py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="elaris-eyebrow">Élaris Guest Portal</p>
            <h1 className="elaris-serif text-3xl sm:text-5xl text-[#F8F4E9] mt-1">
              Welcome, {guestName}
            </h1>
            <p className="text-xs text-[#A89F8E] mt-1">{guestEmail}</p>
          </div>
          <Link href="/reserve?mode=ai" className="elaris-btn-gold text-xs sm:text-sm">
            <Sparkles size={15} /> New Reservation
          </Link>
        </div>

        <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Guest portal tabs">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.href === "/guest" ? pathname === "/guest" : pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`inline-flex items-center gap-2 whitespace-nowrap rounded px-3.5 py-2.5 text-xs font-medium transition-colors border ${
                  active
                    ? "bg-[#D4AF37]/15 border-[#D4AF37]/60 text-[#E8CF91]"
                    : "bg-[#121210] border-white/10 text-[#D8D1C3] hover:border-[#D4AF37]/35 hover:text-[#F8F4E9]"
                }`}
              >
                <Icon size={14} className={active ? "text-[#D4AF37]" : "text-[#A89F8E]"} />
                <span>{tab.label}</span>
                {tab.href === "/guest/notifications" && unreadNotifications > 0 && (
                  <span className="rounded-full bg-[#D4AF37] px-1.5 py-0.5 text-[0.65rem] font-bold text-[#0D0D0D]">
                    {unreadNotifications}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
