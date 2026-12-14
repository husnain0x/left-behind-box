"use client";

import { usePathname } from "next/navigation";
import { ElarisFooter } from "@/components/elaris/elaris-footer";
import { ElarisHeader } from "@/components/elaris/elaris-header";
import { SmoothScrollProvider } from "@/components/elaris/smooth-scroll";

const LUXURY_PREFIXES = [
  "/rooms",
  "/offers",
  "/facilities",
  "/reserve",
  "/about",
  "/contact",
  "/lost-and-found",
  "/guest",
  "/terms",
  "/privacy",
];

export function isLuxuryHotelRoute(pathname: string) {
  if (pathname === "/") return true;
  return LUXURY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

interface AppShellProps {
  guest: { id: string; name: string; email: string } | null;
  staffShellHeader: React.ReactNode;
  staffShellFooter: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ guest, staffShellHeader, staffShellFooter, children }: AppShellProps) {
  const pathname = usePathname() || "/";
  const luxury = isLuxuryHotelRoute(pathname);

  if (luxury) {
    const useSmooth =
      pathname === "/" ||
      pathname.startsWith("/rooms") ||
      pathname === "/offers" ||
      pathname === "/facilities" ||
      pathname === "/about";
    const content = (
      <div className="elaris-shell flex min-h-screen flex-col">
        <ElarisHeader guest={guest} />
        <main className={pathname === "/" ? "flex-1" : "flex-1 pt-[96px] lg:pt-[106px]"}>{children}</main>
        <ElarisFooter />
      </div>
    );
    return useSmooth ? <SmoothScrollProvider>{content}</SmoothScrollProvider> : content;
  }

  return (
    <>
      {staffShellHeader}
      <div className="site-body">{children}</div>
      {staffShellFooter}
    </>
  );
}
