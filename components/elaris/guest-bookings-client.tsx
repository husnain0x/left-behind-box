"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Calendar, Edit3, Loader2, QrCode, ShieldCheck, Tag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { DigitalReservationCard } from "@/components/elaris/digital-reservation-card";
import { formatMoney } from "@/lib/pricing/money";
import type { ReservationRecord } from "@/lib/reservations/engine";

export function GuestBookingsClient({
  initialReservations,
  todayIso,
  initialTab = "all",
}: {
  initialReservations: ReservationRecord[];
  todayIso: string;
  initialTab?: "all" | "upcoming" | "history";
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"all" | "upcoming" | "history">(initialTab);
  const [reservations, setReservations] = useState(initialReservations);
  const [editing, setEditing] = useState<ReservationRecord | null>(null);
  const [editIn, setEditIn] = useState("");
  const [editOut, setEditOut] = useState("");
  const [editAdults, setEditAdults] = useState(2);
  const [editChildren, setEditChildren] = useState(0);
  const [editNotes, setEditNotes] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedPassId, setExpandedPassId] = useState<string | null>(null);

  const filtered = reservations.filter((r) => {
    if (tab === "upcoming") return r.status === "pending" || r.status === "confirmed" || r.status === "checked_in";
    if (tab === "history") return r.status === "checked_out" || r.status === "cancelled" || r.status === "expired" || r.status === "no_show";
    return true;
  });

  function openModify(r: ReservationRecord) {
    setEditing(r);
    setEditIn(r.checkInDate);
    setEditOut(r.checkOutDate);
    setEditAdults(r.adults);
    setEditChildren(r.children);
    setEditNotes(r.specialRequests ?? "");
  }

  async function refreshList() {
    const res = await fetch("/api/reservations");
    if (res.ok) {
      const data = (await res.json()) as { reservations: ReservationRecord[] };
      setReservations(data.reservations);
    }
    router.refresh();
  }

  async function handleModifySubmit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusyId(editing.id);
    try {
      const res = await fetch(`/api/reservations/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkInDate: editIn,
          checkOutDate: editOut,
          adults: editAdults,
          children: editChildren,
          specialRequests: editNotes.trim() || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Unable to update reservation.");
        return;
      }
      toast.success("Reservation updated.");
      setEditing(null);
      await refreshList();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(r: ReservationRecord) {
    if (!window.confirm(`Cancel reservation ${r.bookingReference} (${r.roomTypeName})?`)) return;
    setBusyId(r.id);
    try {
      const res = await fetch(`/api/reservations/${r.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled by guest via Guest Portal" }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Unable to cancel reservation.");
        return;
      }
      toast.success(`Reservation ${r.bookingReference} cancelled.`);
      await refreshList();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {[
          { key: "all", label: `All Bookings (${reservations.length})` },
          {
            key: "upcoming",
            label: `Upcoming & Active (${reservations.filter((r) => ["pending", "confirmed", "checked_in"].includes(r.status)).length})`,
          },
          {
            key: "history",
            label: `Stay History (${reservations.filter((r) => !["pending", "confirmed", "checked_in"].includes(r.status)).length})`,
          },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key as "all" | "upcoming" | "history")}
            className={`px-4 py-2 rounded text-xs font-medium border transition-colors ${
              tab === t.key
                ? "bg-[#D4AF37] text-[#0D0D0D] border-[#D4AF37]"
                : "bg-[#121210] text-[#D8D1C3] border-white/15 hover:border-[#D4AF37]/40"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="elaris-card p-10 text-center space-y-4">
          <Calendar size={28} className="text-[#D4AF37] mx-auto" />
          <h2 className="elaris-serif text-3xl text-[#F8F4E9]">No Reservations in This View</h2>
          <p className="text-sm text-[#A89F8E]">Explore our suites or ask the AI Reservation Concierge to find an available room.</p>
          <Link href="/reserve" className="elaris-btn-gold text-xs">Reserve Your Stay</Link>
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((r) => {
            const canEdit = r.status === "pending" || r.status === "confirmed";
            return (
              <article key={r.id} className="elaris-card overflow-hidden grid md:grid-cols-12">
                <div className="relative md:col-span-4 aspect-[16/10] md:aspect-auto min-h-[190px]">
                  <Image src={r.heroImage} alt={r.roomTypeName} fill sizes="(max-width: 768px) 100vw, 33vw" className="object-cover" />
                </div>
                <div className="md:col-span-8 p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-mono tracking-wider text-[#E8CF91]">{r.bookingReference}</span>
                      <span className="rounded px-2.5 py-0.5 text-[0.7rem] uppercase tracking-[0.14em] border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#E8CF91]">
                        {r.status.replace("_", " ")}
                      </span>
                    </div>
                    <h3 className="elaris-serif text-2xl sm:text-3xl text-[#F8F4E9]">{r.roomTypeName}</h3>
                    <p className="text-xs text-[#C9A96E]">
                      {r.roomLabel} · Floor {r.floor} ({r.wing}) · {r.bedConfiguration}
                    </p>
                    <p className="text-sm text-[#D8D1C3]">
                      {r.checkInDate} → {r.checkOutDate} ({r.nights} {r.nights === 1 ? "night" : "nights"}) · {r.adults} adult(s)
                      {r.children > 0 ? `, ${r.children} child(ren)` : ""}
                    </p>
                    {r.specialRequests && (
                      <p className="text-xs text-[#A89F8E]">Request: {r.specialRequests}</p>
                    )}
                    {r.appliedPromotionCode && (
                      <p className="text-xs text-[#E8CF91] inline-flex items-center gap-1.5">
                        <Tag size={13} className="text-[#D4AF37]" />
                        Offer {r.appliedPromotionCode}
                        {r.discountMinor ? ` (−${formatMoney(r.discountMinor, r.currency ?? "PKR")})` : ""}
                      </p>
                    )}
                    {r.stayId && (
                      <p className="text-xs text-[#5FB889] inline-flex items-center gap-1.5">
                        <ShieldCheck size={14} /> Verified hotel stay linked to Left-Behind Box guest care
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      {r.totalMinor !== null && r.totalMinor !== undefined && (
                        <p className="elaris-serif text-xl text-[#E8CF91] leading-none">
                          {formatMoney(r.totalMinor, r.currency ?? "PKR")}
                        </p>
                      )}
                      <span className="text-[0.7rem] text-[#B99B67] block">
                        {r.maskedPaymentLabel ?? "Pay at Property (Demonstration)"} · {r.paymentStatus.replace("_", " ")}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedPassId((cur) => (cur === r.id ? null : r.id))}
                        className="inline-flex items-center gap-1.5 rounded border border-[#D4AF37]/45 bg-[#D4AF37]/12 px-3 py-1.5 text-xs font-medium text-[#E8CF91] hover:bg-[#D4AF37]/20 transition-colors"
                      >
                        <QrCode size={13} />
                        {expandedPassId === r.id ? "Hide Pass" : "Digital Pass"}
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => openModify(r)}
                            disabled={busyId === r.id}
                            className="elaris-btn-outline text-xs min-h-[38px] px-3.5 py-1.5"
                          >
                            <Edit3 size={13} /> Modify
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancel(r)}
                            disabled={busyId === r.id}
                            className="inline-flex items-center gap-1.5 rounded border border-[#E26D5C]/45 px-3.5 py-1.5 text-xs text-[#F2B5AC] hover:bg-[#E26D5C]/15 transition-colors"
                          >
                            {busyId === r.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                            Cancel
                          </button>
                        </>
                      )}
                      {r.status === "checked_out" && (
                        <Link href="/guest/lost-and-found" className="elaris-btn-outline text-xs min-h-[38px] px-3.5 py-1.5">
                          Forgot an Item? Report →
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
                {expandedPassId === r.id && (
                  <div className="md:col-span-12 border-t border-[#D4AF37]/25 p-5 bg-[#090908]">
                    <DigitalReservationCard reservation={r} compact />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleModifySubmit} className="w-full max-w-md rounded-md border border-[#D4AF37]/45 bg-[#121210] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="elaris-serif text-2xl text-[#F8F4E9]">Modify {editing.bookingReference}</h2>
              <button type="button" onClick={() => setEditing(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mod-in" className="block text-xs text-[#C9A96E] mb-1">Check-in</label>
                <input id="mod-in" type="date" value={editIn} min={todayIso} onChange={(e) => setEditIn(e.target.value)} required className="elaris-input text-xs" />
              </div>
              <div>
                <label htmlFor="mod-out" className="block text-xs text-[#C9A96E] mb-1">Checkout</label>
                <input id="mod-out" type="date" value={editOut} min={editIn} onChange={(e) => setEditOut(e.target.value)} required className="elaris-input text-xs" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mod-a" className="block text-xs text-[#C9A96E] mb-1">Adults</label>
                <input id="mod-a" type="number" min={1} max={8} value={editAdults} onChange={(e) => setEditAdults(Number(e.target.value))} className="elaris-input text-xs" />
              </div>
              <div>
                <label htmlFor="mod-c" className="block text-xs text-[#C9A96E] mb-1">Children</label>
                <input id="mod-c" type="number" min={0} max={6} value={editChildren} onChange={(e) => setEditChildren(Number(e.target.value))} className="elaris-input text-xs" />
              </div>
            </div>
            <div>
              <label htmlFor="mod-req" className="block text-xs text-[#C9A96E] mb-1">Special Requests</label>
              <textarea id="mod-req" rows={3} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} className="elaris-textarea text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="elaris-btn-outline text-xs">Close</button>
              <button type="submit" disabled={busyId === editing.id} className="elaris-btn-gold text-xs">
                {busyId === editing.id ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
