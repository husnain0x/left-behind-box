import type { Metadata } from "next";
import Link from "next/link";
import { Archive, LogOut, UserRound, UsersRound } from "lucide-react";
import { signOutStaff } from "@/app/staff-actions";
import { Button } from "@/components/ui/button";
import { canManageCustody, canManageStays, staffRoleLabels } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import "@fontsource-variable/dm-sans";
import "@fontsource/instrument-serif";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Left-Behind Box", template: "%s | Left-Behind Box" },
  description: "The front desk register for found property.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const staff = await getStaff();
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className={staff ? "shell header-inner signed-in" : "shell header-inner"}>
            <Link href="/" className="brand" aria-label="Left-Behind Box home">
              <span className="brand-mark"><Archive aria-hidden="true" size={21} strokeWidth={1.7} /></span>
              <span>Left-Behind Box</span>
            </Link>
            {staff && (
              <div className="header-tools">
                {canManageStays(staff.role) && (
                  <nav className="staff-nav" aria-label="Staff">
                    <Link className="header-link" href="/stays" prefetch={false}>
                      <UsersRound aria-hidden="true" size={17} strokeWidth={1.8} />
                      Guest stays
                    </Link>
                    <Link className="header-link" href="/reports" prefetch={false}>Lost item reports</Link>
                    {canManageCustody(staff.role) && <Link className="header-link" href="/manager" prefetch={false}>Manager dashboard</Link>}
                  </nav>
                )}
                <div className="staff-account">
                  <div className="staff-identity" role="group" aria-label="Signed-in staff">
                    <span className="staff-avatar"><UserRound aria-hidden="true" size={17} strokeWidth={1.8} /></span>
                    <span className="staff-account-copy">
                      <strong>{staff.name}</strong>
                      <span>{staffRoleLabels[staff.role]}</span>
                    </span>
                  </div>
                  <form action={signOutStaff}>
                    <Button type="submit" variant="outline" className="sign-out">
                      <LogOut aria-hidden="true" />Sign out
                    </Button>
                  </form>
                </div>
              </div>
            )}
            {!staff && <Link className="header-link" href="/report">Report a lost item</Link>}
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
