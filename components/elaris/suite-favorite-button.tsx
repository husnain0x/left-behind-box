"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { toast } from "sonner";

export function SuiteFavoriteButton({
  roomTypeId,
  roomSlug,
  guestSignedIn,
}: {
  roomTypeId: string;
  roomSlug?: string;
  guestSignedIn: boolean;
}) {
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!guestSignedIn) return;
    let active = true;
    fetch("/api/guest/preferences")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { favoriteRoomTypeIds?: string[] } | null) => {
        if (!active || !data) return;
        setSaved(Boolean(data.favoriteRoomTypeIds?.includes(roomTypeId)));
      })
      .catch(() => {});

    if (roomSlug) {
      void fetch("/api/guest/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recordViewedSlug: roomSlug }),
      }).catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [guestSignedIn, roomTypeId, roomSlug]);

  async function toggleFavorite() {
    if (!guestSignedIn) {
      toast.info("Sign in to your Élaris guest account to save favourite suites.");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/guest/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toggleFavoriteRoomTypeId: roomTypeId }),
      });
      if (res.ok) {
        const data = (await res.json()) as { favoriteRoomTypeIds?: string[] };
        const next = Boolean(data.favoriteRoomTypeIds?.includes(roomTypeId));
        setSaved(next);
        toast.success(next ? "Saved to your favourite suites." : "Removed from favourite suites.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggleFavorite}
      disabled={busy}
      aria-pressed={saved}
      aria-label={saved ? "Remove from favourite suites" : "Save to favourite suites"}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition-colors ${
        saved
          ? "border-[#D4AF37] bg-[#D4AF37]/20 text-[#E8CF91]"
          : "border-white/20 bg-[#121210]/85 text-[#D8D1C3] hover:border-[#D4AF37]/60 hover:text-[#E8CF91]"
      }`}
    >
      <Heart size={14} className={saved ? "fill-[#D4AF37] text-[#D4AF37]" : ""} />
      <span>{saved ? "Saved Suite" : "Save Suite"}</span>
    </button>
  );
}
