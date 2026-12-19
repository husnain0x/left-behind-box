"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";

export type Portal = "guest" | "staff";
type Mode = "light" | "dark";
const Theme = createContext({ dark: false, toggle: () => {} });

export function PortalTheme({ portal, initial, children }: {
  portal: Portal;
  initial: Record<Portal, Mode>;
  children: ReactNode;
}) {
  const [preferences, setPreferences] = useState(initial);
  const dark = preferences[portal] === "dark";
  function toggle() {
    const next = dark ? "light" : "dark";
    setPreferences(previous => ({ ...previous, [portal]: next }));
    document.cookie = `elaris-${portal}-theme=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }
  return (
    <Theme.Provider value={{ dark, toggle }}>
      <div data-portal={portal} data-theme={preferences[portal]}>{children}</div>
    </Theme.Provider>
  );
}

export const usePortalTheme = () => useContext(Theme);

export function ThemeSwitch() {
  const { dark, toggle } = usePortalTheme();
  const label = dark ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button type="button" className="theme-switch" onClick={toggle} aria-label={label} title={label}>
      {dark ? <Sun size={19} aria-hidden /> : <Moon size={19} aria-hidden />}
      <span>{dark ? "Light" : "Dark"}</span>
    </button>
  );
}
