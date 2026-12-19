"use client";

import { PortalTheme, type Portal } from "@/components/portal-theme";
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
  themes: Record<Portal, "light" | "dark">;
  guest: { id: string; name: string; email: string } | null;
  staffShellHeader: React.ReactNode;
  staffShellFooter: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ themes, ...props }: AppShellProps) {
  const portal = isLuxuryHotelRoute(usePathname() || "/") ? "guest" : "staff";
  return (
    <PortalTheme initial={themes} portal={portal}>
      <PortalContent {...props} />
    </PortalTheme>
  );
}

function PortalContent({ guest, staffShellHeader, staffShellFooter, children }: Omit<AppShellProps, "themes">) {
  const pathname = usePathname() || "/";
  const luxury = isLuxuryHotelRoute(pathname);

  if (luxury) {
    const useSmooth =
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
