"use client";

import Link from "next/link";
import { useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";

interface GuestNotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  actionHref: string | null;
  readAt: string | null;
  createdAt: string;
}

export function GuestNotificationsClient({ initial }: { initial: GuestNotificationItem[] }) {
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function markAllRead() {
    setBusy(true);
    try {
      const res = await fetch("/api/guest/notifications", { method: "PATCH", body: JSON.stringify({}) });
      if (res.ok) {
        setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
        toast.success("All notifications marked as read.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-center justify-between gap-4">
        <h2 className="elaris-serif text-3xl text-[#F8F4E9]">Inbox ({items.length})</h2>
        {items.some((i) => !i.readAt) && (
          <button type="button" onClick={markAllRead} disabled={busy} className="elaris-btn-outline text-xs min-h-[38px]">
            <CheckCheck size={14} /> Mark All Read
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="elaris-card p-10 text-center space-y-2">
          <Bell size={26} className="text-[#D4AF37] mx-auto" />
          <p className="text-sm text-[#D8D1C3]">No notifications yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <article
              key={n.id}
              className={`elaris-card p-5 space-y-2 ${!n.readAt ? "border-[#D4AF37]/45 bg-[#151410]" : ""}`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {!n.readAt && <span className="h-2 w-2 rounded-full bg-[#D4AF37]" />}
                  <h3 className="text-sm font-semibold text-[#F8F4E9]">{n.title}</h3>
                </div>
                <span className="text-[0.7rem] text-[#A89F8E]">{n.createdAt.slice(0, 16).replace("T", " ")}</span>
              </div>
              <p className="text-xs text-[#D8D1C3] leading-relaxed">{n.body}</p>
              {n.actionHref && (
                <Link href={n.actionHref} className="inline-block text-xs text-[#E8CF91] hover:text-[#D4AF37]">
                  Open details →
                </Link>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
