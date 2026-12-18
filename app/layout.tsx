import type { Metadata } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import Link from "next/link";
import {
  Archive,
  BarChart3,
  CalendarCheck,
  ClipboardList,
  History,
  LogOut,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
} from "lucide-react";
import { Toaster } from "sonner";
import { signOutStaff } from "@/app/staff-actions";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { getGuest } from "@/lib/guest-session";
import {
  canManageCustody,
  canManageStays,
  canUseAiMatching,
  staffRoleLabels,
} from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import "@fontsource-variable/dm-sans";
import "@fontsource/instrument-serif";
import "./globals.css";
import "./elaris.css";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.BETTER_AUTH_URL || "https://left-behind-box.vercel.app"),
  title: {
    default: "Élaris Hotels — Every Stay, Extraordinary.",
    template: "%s | Élaris Hotels",
  },
  description:
    "Élaris Hotels combines international luxury hospitality, database-verified AI suite reservations, and Left-Behind Box AI lost-and-found guest care.",
  openGraph: {
    title: "Élaris Hotels — Every Stay, Extraordinary.",
    description:
      "An exclusive hospitality experience defined by luxury, comfort, real-time AI suite reservations, and Left-Behind Box guest care.",
    type: "website",
    images: [{ url: "/images/elaris/hero-lobby.webp", width: 1344, height: 756, alt: "Élaris Hotels Grand Lobby" }],
  },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [staff, guest] = await Promise.all([getStaff(), getGuest()]);

  const staffHeader = (
    <header className="site-header">
      <div className={staff ? "shell header-inner signed-in" : "shell header-inner"}>
        <Link href={staff ? "/dashboard" : "/"} className="brand">
          <span className="brand-mark"><Archive aria-hidden="true" size={21} strokeWidth={1.7} /></span>
          <span>Élaris · Left-Behind Box</span>
        </Link>
        {staff ? (
          <div className="header-tools">
            <nav className="staff-nav" aria-label="Primary navigation">
              <Link className="header-link" href="/dashboard" prefetch={false}>
                <BarChart3 aria-hidden="true" size={16} strokeWidth={1.8} />
                Dashboard
              </Link>
              <Link className="header-link" href="/items" prefetch={false}>
                <Archive aria-hidden="true" size={16} strokeWidth={1.8} />
                Found items
              </Link>
              {(staff.role === "front_desk" || staff.role === "manager") && (
                <Link className="header-link" href="/reservations" prefetch={false}>
                  <CalendarCheck aria-hidden="true" size={16} strokeWidth={1.8} />
                  Reservations
                </Link>
              )}
              {canUseAiMatching(staff.role) && (
                <>
                  <Link className="header-link" href="/reports" prefetch={false}>
                    <Sparkles aria-hidden="true" size={16} strokeWidth={1.8} />
                    Reports &amp; AI
                  </Link>
                  <Link className="header-link" href="/ai-history" prefetch={false}>
                    <History aria-hidden="true" size={16} strokeWidth={1.8} />
                    AI history
                  </Link>
                </>
              )}
              {canManageStays(staff.role) && (
                <Link className="header-link" href="/stays" prefetch={false}>
                  <UsersRound aria-hidden="true" size={16} strokeWidth={1.8} />
                  Stays
                </Link>
              )}
              {canManageCustody(staff.role) && (
                <Link className="header-link" href="/manager" prefetch={false}>
                  <ShieldCheck aria-hidden="true" size={16} strokeWidth={1.8} />
                  Manager
                </Link>
              )}
            </nav>
            <div className="staff-account">
              <Link href="/profile" className="staff-identity profile-link" title="Profile and settings">
                <span className="staff-avatar"><UserRound aria-hidden="true" size={17} strokeWidth={1.8} /></span>
                <span className="staff-account-copy">
                  <strong>{staff.name}</strong>
                  <span>{staffRoleLabels[staff.role]}</span>
                  <span className="sr-only">Profile and settings</span>
                </span>
              </Link>
              <form action={signOutStaff}>
                <Button type="submit" variant="outline" className="sign-out">
                  <LogOut aria-hidden="true" />Sign out
                </Button>
              </form>
            </div>
          </div>
        ) : (
          <nav className="public-nav" aria-label="Public navigation">
            <Link className="header-link" href="/">Élaris Home</Link>
            <Link className="header-link" href="/report">
              <ClipboardList aria-hidden="true" size={16} strokeWidth={1.8} />
              Report lost item
            </Link>
            <Link className="header-link" href="/report/status">Check status</Link>
            <Link className="header-link" href="/login">Staff sign in</Link>
            <Button asChild className="nav-cta">
              <Link href="/register">Evaluator workspace</Link>
            </Button>
          </nav>
        )}
      </div>
    </header>
  );

  const staffFooter = (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <p className="footer-brand">
          <strong>Élaris Hotels · Left-Behind Box</strong> — AI-assisted hotel lost-and-found &amp; guest operations. Staff always retain final release authority.
        </p>
        <nav className="footer-links" aria-label="Footer">
          <Link href="/">Élaris Hotels</Link>
          <Link href="/report">Report a lost item</Link>
          <Link href="/report/status">Check report status</Link>
          <Link href="/privacy">Privacy &amp; AI policy</Link>
        </nav>
      </div>
    </footer>
  );

  return (
    <html lang="en" className={`${cormorant.variable} ${inter.variable}`}>
      <body>
        <AppShell
          guest={guest ? { id: guest.id, name: guest.name, email: guest.email } : null}
          staffShellHeader={staffHeader}
          staffShellFooter={staffFooter}
        >
          {children}
        </AppShell>
        <Toaster
          position="bottom-right"
          theme="dark"
          toastOptions={{
            style: {
              background: "#141413",
              border: "1px solid rgba(212, 175, 55, 0.35)",
              color: "#F8F4E9",
            },
          }}
        />
      </body>
    </html>
  );
}
