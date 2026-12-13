"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CalendarCheck, CheckCircle2, DoorOpen, Loader2, LogIn, LogOut, Search, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { OperationalRoomRecord, ReservationRecord } from "@/lib/reservations/engine";

interface RoomBlockDto {
  id: string;
  roomId: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export function StaffReservationsClient({
  initialReservations,
  initialRooms,
  initialBlocks,
  isManager,
}: {
  initialReservations: ReservationRecord[];
  initialRooms: OperationalRoomRecord[];
  initialBlocks: RoomBlockDto[];
  isManager: boolean;
}) {
  const router = useRouter();
  const [reservations, setReservations] = useState(initialReservations);
  const [rooms, setRooms] = useState(initialRooms);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Manager room maintenance block form
  const [blockRoomId, setBlockRoomId] = useState(initialRooms[0]?.id ?? "101");
  const [blockStart, setBlockStart] = useState("");
  const [blockEnd, setBlockEnd] = useState("");
  const [blockReason, setBlockReason] = useState("");
  const [blockPending, setBlockPending] = useState(false);

  const visible = reservations.filter((r) => {
    if (statusFilter !== "all" && r.status !== statusFilter) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        r.bookingReference.toLowerCase().includes(q) ||
        r.guestName.toLowerCase().includes(q) ||
        r.guestEmail.toLowerCase().includes(q) ||
        r.roomLabel.toLowerCase().includes(q) ||
        r.roomTypeName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  async function reloadAll() {
    const [resR, roomsR] = await Promise.all([
      fetch("/api/staff/reservations"),
      fetch("/api/staff/rooms"),
    ]);
    if (resR.ok) {
      const d = (await resR.json()) as { reservations: ReservationRecord[] };
      setReservations(d.reservations);
    }
    if (roomsR.ok) {
      const d = (await roomsR.json()) as { rooms: OperationalRoomRecord[]; blocks: RoomBlockDto[] };
      setRooms(d.rooms);
      setBlocks(d.blocks);
    }
    router.refresh();
  }

  async function runTransition(reservationId: string, action: "check_in" | "check_out" | "cancel" | "no_show") {
    setBusyId(reservationId);
    try {
      const res = await fetch(`/api/staff/reservations/${reservationId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as { error?: string; stayId?: string | null };
      if (!res.ok) {
        toast.error(data.error ?? "Action could not be completed.");
        return;
      }
      if (action === "check_in") {
        toast.success(`Guest checked in — verified stay (${data.stayId ?? "linked"}) created for Left-Behind Box!`);
      } else if (action === "check_out") {
        toast.success("Guest checked out — stay checkout timestamp recorded & room marked for turnover.");
      } else {
        toast.success(`Reservation updated to ${action.replace("_", " ")}.`);
      }
      await reloadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function updateRoomOp(roomId: string, patch: Partial<OperationalRoomRecord>) {
    setBusyId(roomId);
    try {
      const res = await fetch("/api/staff/rooms", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId, ...patch }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) toast.error(data.error ?? "Unable to update room.");
      else {
        toast.success(`Room ${roomId} status updated.`);
        await reloadAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function createBlock(e: FormEvent) {
    e.preventDefault();
    setBlockPending(true);
    try {
      const res = await fetch("/api/staff/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: blockRoomId, startDate: blockStart, endDate: blockEnd, reason: blockReason }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) toast.error(data.error ?? "Could not add block.");
      else {
        toast.success("Maintenance block scheduled.");
        setBlockReason("");
        await reloadAll();
      }
    } finally {
      setBlockPending(false);
    }
  }

  async function removeBlock(blockId: string) {
    const res = await fetch(`/api/staff/rooms?blockId=${blockId}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Maintenance block removed.");
      await reloadAll();
    }
  }

  const confirmedCount = reservations.filter((r) => r.status === "confirmed").length;
  const checkedInCount = reservations.filter((r) => r.status === "checked_in").length;
  const checkedOutCount = reservations.filter((r) => r.status === "checked_out").length;
  const availableRoomsCount = rooms.filter((r) => r.operationalStatus === "available" && r.isReservable).length;

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="form-panel p-4">
          <p className="text-xs uppercase tracking-wider text-[var(--muted)]">Confirmed Arrivals</p>
          <p className="text-3xl font-bold text-[var(--primary)] mt-1">{confirmedCount}</p>
        </div>
        <div className="form-panel p-4">
          <p className="text-xs uppercase tracking-wider text-[var(--muted)]">Active Checked-In Stays</p>
          <p className="text-3xl font-bold text-[var(--primary)] mt-1">{checkedInCount}</p>
        </div>
        <div className="form-panel p-4">
          <p className="text-xs uppercase tracking-wider text-[var(--muted)]">Completed Checkouts</p>
          <p className="text-3xl font-bold text-[var(--primary)] mt-1">{checkedOutCount}</p>
        </div>
        <div className="form-panel p-4">
          <p className="text-xs uppercase tracking-wider text-[var(--muted)]">Reservable Rooms</p>
          <p className="text-3xl font-bold text-[var(--primary)] mt-1">{availableRoomsCount} / {rooms.length}</p>
        </div>
      </div>

      {/* Reservations Queue */}
      <section className="form-panel space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="section-icon"><CalendarCheck size={19} /></span>
            <div>
              <h2 className="text-lg font-bold text-[var(--primary)]">Hotel Reservations &amp; Check-In / Checkout</h2>
              <p className="text-xs text-[var(--muted)]">
                Recording check-in creates a verified stay in <Link href="/stays" className="underline">Guest Stays</Link> that feeds Left-Behind Box lost-item evidence.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ref, guest, room…"
                className="pl-8 pr-3 py-2 text-sm rounded border border-[var(--border)] bg-white"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded border border-[var(--border)] bg-white"
              aria-label="Filter reservation status"
            >
              <option value="all">All statuses</option>
              <option value="confirmed">Confirmed</option>
              <option value="checked_in">Checked in</option>
              <option value="checked_out">Checked out</option>
              <option value="cancelled">Cancelled</option>
              <option value="no_show">No-show</option>
            </select>
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="register-notice">No reservations match the current filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--muted)]">
                  <th className="py-2.5 pr-3">Reference</th>
                  <th className="py-2.5 pr-3">Guest</th>
                  <th className="py-2.5 pr-3">Room</th>
                  <th className="py-2.5 pr-3">Dates</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">Stay Link</th>
                  <th className="py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--border)]/60 align-top">
                    <td className="py-3 pr-3 font-mono text-xs font-semibold text-[var(--primary)]">
                      {r.bookingReference}
                      {r.aiRunId && <span className="block text-[0.68rem] text-emerald-700 font-sans">AI Assisted</span>}
                    </td>
                    <td className="py-3 pr-3">
                      <strong className="block">{r.guestName}</strong>
                      <span className="text-xs text-[var(--muted)]">{r.guestEmail}</span>
                    </td>
                    <td className="py-3 pr-3">
                      <strong className="block">{r.roomLabel}</strong>
                      <span className="text-xs text-[var(--muted)]">{r.roomTypeName} · Floor {r.floor}</span>
                    </td>
                    <td className="py-3 pr-3 text-xs whitespace-nowrap">
                      {r.checkInDate} → {r.checkOutDate}
                      <span className="block text-[var(--muted)]">{r.adults}A / {r.children}C ({r.nights}n)</span>
                    </td>
                    <td className="py-3 pr-3">
                      <span className="inline-block rounded px-2 py-0.5 text-xs font-semibold bg-[var(--accent)] text-[var(--primary)]">
                        {r.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs">
                      {r.stayId ? (
                        <Link href="/stays" className="inline-flex items-center gap-1 text-emerald-800 underline">
                          <CheckCircle2 size={13} /> Linked Stay
                        </Link>
                      ) : (
                        <span className="text-[var(--muted)]">Pending check-in</span>
                      )}
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {(r.status === "confirmed" || r.status === "pending") && (
                          <>
                            <Button
                              className="text-xs px-3 py-1.5 min-h-[34px]"
                              disabled={busyId === r.id}
                              onClick={() => runTransition(r.id, "check_in")}
                            >
                              {busyId === r.id ? <Loader2 size={13} className="animate-spin" /> : <LogIn size={13} />}
                              Check In
                            </Button>
                            <Button
                              className="text-xs px-3 py-1.5 min-h-[34px]"
                              variant="outline"
                              disabled={busyId === r.id}
                              onClick={() => runTransition(r.id, "no_show")}
                            >
                              No-show
                            </Button>
                            <Button
                              className="text-xs px-3 py-1.5 min-h-[34px]"
                              variant="outline"
                              disabled={busyId === r.id}
                              onClick={() => runTransition(r.id, "cancel")}
                            >
                              Cancel
                            </Button>
                          </>
                        )}
                        {r.status === "checked_in" && (
                          <Button
                            className="text-xs px-3 py-1.5 min-h-[34px]"
                            disabled={busyId === r.id}
                            onClick={() => runTransition(r.id, "check_out")}
                          >
                            {busyId === r.id ? <Loader2 size={13} className="animate-spin" /> : <LogOut size={13} />}
                            Record Checkout
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Room Inventory & Maintenance Controls */}
      <section className="form-panel space-y-5">
        <div className="flex items-center gap-2.5">
          <span className="section-icon"><DoorOpen size={19} /></span>
          <div>
            <h2 className="text-lg font-bold text-[var(--primary)]">Room Operational Status &amp; Inventory</h2>
            <p className="text-xs text-[var(--muted)]">Rooms marked Maintenance or Out of Service are automatically excluded from direct and AI availability searches.</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--muted)]">
                <th className="py-2 pr-3">Room</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Floor / Wing</th>
                <th className="py-2 pr-3">Operational</th>
                <th className="py-2 pr-3">Housekeeping</th>
                <th className="py-2">Active Bookings</th>
              </tr>
            </thead>
            <tbody>
              {rooms.map((rm) => (
                <tr key={rm.id} className="border-b border-[var(--border)]/60">
                  <td className="py-2.5 pr-3 font-semibold">{rm.label}</td>
                  <td className="py-2.5 pr-3 text-xs">{rm.roomTypeName}</td>
                  <td className="py-2.5 pr-3 text-xs text-[var(--muted)]">Floor {rm.floor} · {rm.wing}</td>
                  <td className="py-2.5 pr-3">
                    <select
                      aria-label={`Operational status for ${rm.label}`}
                      value={rm.operationalStatus}
                      disabled={busyId === rm.id}
                      onChange={(e) =>
                        updateRoomOp(rm.id, {
                          operationalStatus: e.target.value as OperationalRoomRecord["operationalStatus"],
                        })
                      }
                      className="text-xs rounded border border-[var(--border)] bg-white px-2 py-1"
                    >
                      <option value="available">Available</option>
                      <option value="maintenance">Maintenance</option>
                      <option value="out_of_service">Out of service</option>
                    </select>
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      aria-label={`Housekeeping status for ${rm.label}`}
                      value={rm.housekeepingStatus}
                      disabled={busyId === rm.id}
                      onChange={(e) =>
                        updateRoomOp(rm.id, {
                          housekeepingStatus: e.target.value as OperationalRoomRecord["housekeepingStatus"],
                        })
                      }
                      className="text-xs rounded border border-[var(--border)] bg-white px-2 py-1"
                    >
                      <option value="inspected">Inspected</option>
                      <option value="clean">Clean</option>
                      <option value="turnover">Turnover</option>
                      <option value="occupied">Occupied</option>
                    </select>
                  </td>
                  <td className="py-2.5 text-xs">{rm.activeReservationCount} booking(s) · {rm.activeBlockCount} block(s)</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {isManager && (
          <div className="pt-4 border-t border-[var(--border)] space-y-4">
            <h3 className="text-sm font-bold text-[var(--primary)] flex items-center gap-2">
              <ShieldAlert size={16} /> Manager Maintenance Date Blocks
            </h3>
            <form onSubmit={createBlock} className="grid gap-3 sm:grid-cols-5 items-end">
              <div>
                <label htmlFor="blk-room" className="block text-xs mb-1">Room</label>
                <select id="blk-room" value={blockRoomId} onChange={(e) => setBlockRoomId(e.target.value)} className="w-full text-xs rounded border border-[var(--border)] bg-white px-2 py-2">
                  {rooms.map((rm) => <option key={rm.id} value={rm.id}>{rm.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="blk-s" className="block text-xs mb-1">Start Date</label>
                <input id="blk-s" type="date" required value={blockStart} onChange={(e) => setBlockStart(e.target.value)} className="w-full text-xs rounded border border-[var(--border)] bg-white px-2 py-2" />
              </div>
              <div>
                <label htmlFor="blk-e" className="block text-xs mb-1">End Date</label>
                <input id="blk-e" type="date" required value={blockEnd} min={blockStart} onChange={(e) => setBlockEnd(e.target.value)} className="w-full text-xs rounded border border-[var(--border)] bg-white px-2 py-2" />
              </div>
              <div>
                <label htmlFor="blk-r" className="block text-xs mb-1">Reason</label>
                <input id="blk-r" required value={blockReason} onChange={(e) => setBlockReason(e.target.value)} placeholder="HVAC servicing" className="w-full text-xs rounded border border-[var(--border)] bg-white px-2 py-2" />
              </div>
              <Button type="submit" disabled={blockPending} className="text-xs px-3 py-2 min-h-[36px]">
                {blockPending ? "Adding…" : "Add Block"}
              </Button>
            </form>

            {blocks.length > 0 && (
              <ul className="space-y-1.5 text-xs">
                {blocks.map((b) => (
                  <li key={b.id} className="flex items-center justify-between rounded border border-[var(--border)] px-3 py-2 bg-white">
                    <span>
                      <strong>Room {b.roomId}</strong> · {b.startDate} → {b.endDate} — {b.reason}
                    </span>
                    <button type="button" onClick={() => removeBlock(b.id)} className="text-red-700 inline-flex items-center gap-1 hover:underline">
                      <Trash2 size={13} /> Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
