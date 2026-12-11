import type { Metadata } from "next";
import Link from "next/link";
import {
  Archive,
  BarChart3,
  ClipboardList,
  History,
  LogOut,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
} from "lucide-react";
import { signOutStaff } from "@/app/staff-actions";
import { Button } from "@/components/ui/button";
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

export const metadata: Metadata = {
  title: { default: "Left-Behind Box", template: "%s | Left-Behind Box" },
  description: "AI-assisted hotel lost-and-found management system with grounded semantic matching and human verification.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const staff = await getStaff();
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className={staff ? "shell header-inner signed-in" : "shell header-inner"}>
            <Link href={staff ? "/dashboard" : "/"} className="brand" aria-label="Left-Behind Box home">
              <span className="brand-mark"><Archive aria-hidden="true" size={21} strokeWidth={1.7} /></span>
              <span>Left-Behind Box</span>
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
                  <Link href="/profile" className="staff-identity profile-link" aria-label="Profile and settings">
                    <span className="staff-avatar"><UserRound aria-hidden="true" size={17} strokeWidth={1.8} /></span>
                    <span className="staff-account-copy">
                      <strong>{staff.name}</strong>
                      <span>{staffRoleLabels[staff.role]}</span>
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
                <Link className="header-link" href="/report">
                  <ClipboardList aria-hidden="true" size={16} strokeWidth={1.8} />
                  Report lost item
                </Link>
                <Link className="header-link" href="/report/status">Check status</Link>
                <Link className="header-link" href="/login">Sign in</Link>
                <Button asChild className="nav-cta">
                  <Link href="/register">Create account</Link>
                </Button>
              </nav>
            )}
          </div>
        </header>
        <div className="site-body">{children}</div>
        <footer className="site-footer">
          <div className="shell footer-inner">
            <p className="footer-brand">
              <strong>Left-Behind Box</strong> — AI-assisted hotel lost-and-found operations. Staff always retain final release authority.
            </p>
            <nav className="footer-links" aria-label="Footer">
              <Link href="/">Overview</Link>
              <Link href="/report">Report a lost item</Link>
              <Link href="/report/status">Check report status</Link>
              <Link href="/privacy">Privacy &amp; AI policy</Link>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
