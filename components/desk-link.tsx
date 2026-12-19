"use client";

import { useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function DeskLink({ href, children }: { href: string; children: React.ReactNode }) {
  const path = usePathname();
  const active = path === href || path.startsWith(href + "/");
  return (
    <Link href={href} className="header-link" aria-current={active ? "page" : undefined} prefetch={false}>
      {children}
    </Link>
  );
}

export function PublicMenu({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <nav className="desk-menu" aria-label="Public navigation" onKeyDown={e => {
      if (open && e.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }}>
      <button type="button" ref={toggle} aria-expanded={open} aria-controls="desk-links" onClick={() => setOpen(!open)}>
        {open ? <X size={18} /> : <Menu size={18} />} Menu
      </button>
      <div className="public-nav" id="desk-links" data-open={open} onClick={() => setOpen(false)}>
        {children}
      </div>
    </nav>
  );
}
