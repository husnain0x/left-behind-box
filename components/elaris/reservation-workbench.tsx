"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { DayPicker, type DateRange } from "react-day-picker";
import "react-day-picker/style.css";
import { format, parseISO } from "date-fns";
import { AnimatePresence, motion } from "motion/react";
import {
  Accessibility,
  AlertCircle,
  ArrowRight,
  BedDouble,
  Calendar,
  Check,
  CheckCircle2,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { AiReservationPipelineResult, AiRoomRecommendation } from "@/lib/reservations/ai-engine";
import type { AlternativeAvailability, ReservationRecord, RoomTypeRecord } from "@/lib/reservations/engine";

interface AvailableRoomDto {
  roomId: string;
  roomLabel: string;
  roomTypeId: string;
  roomTypeSlug: string;
  roomTypeName: string;
  subtitle: string;
  description: string;
  bedConfiguration: string;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  sizeSqm: number;
  floor: number;
  wing: string;
  viewType: string;
  isQuietZone: boolean;
  isAccessible: boolean;
  amenities: string[];
  heroImage: string;
  rateNotice: string;
}

interface ReservationWorkbenchProps {
  roomTypes: RoomTypeRecord[];
  guest: { id: string; name: string; email: string } | null;
  todayIso: string;
  initialMode: "ai" | "direct";
  initialCheckIn: string;
  initialCheckOut: string;
  initialAdults: number;
  initialChildren: number;
  initialRoomTypeId: string;
  initialPrompt: string;
}

const EXAMPLE_PROMPTS = [
  "I need a quiet room for two adults from 2026-12-20 to 2026-12-23, preferably on a higher floor with a king-size bed.",
  "I need a family room for four people next weekend.",
  "Mujhe 2 logon ke liye 2026-12-22 se 2026-12-25 tak upar wale floor par khamosh kamra chahiye.",
  "Looking for an accessible suite with step-free entry from 2026-12-26 to 2026-12-28 for 2 adults.",
];

export function ReservationWorkbench({
  roomTypes,
  guest,
  todayIso,
  initialMode,
  initialCheckIn,
  initialCheckOut,
  initialAdults,
  initialChildren,
  initialRoomTypeId,
  initialPrompt,
}: ReservationWorkbenchProps) {
  const [mode, setMode] = useState<"ai" | "direct">(initialMode);

  // Shared booking dates & guest count
  const [checkInDate, setCheckInDate] = useState(initialCheckIn);
  const [checkOutDate, setCheckOutDate] = useState(initialCheckOut);
  const [adults, setAdults] = useState(initialAdults);
  const [children, setChildren] = useState(initialChildren);
  const [roomTypeId, setRoomTypeId] = useState(initialRoomTypeId);
  const [quietPreferred, setQuietPreferred] = useState(false);
  const [highFloorPreferred, setHighFloorPreferred] = useState(false);
  const [accessibleRequired, setAccessibleRequired] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);

  // Direct search state
  const [directLoading, setDirectLoading] = useState(false);
  const [directError, setDirectError] = useState("");
  const [directRooms, setDirectRooms] = useState<AvailableRoomDto[] | null>(null);
  const [directAlternatives, setDirectAlternatives] = useState<AlternativeAvailability[]>([]);

  // AI Concierge state
  const [prompt, setPrompt] = useState(initialPrompt);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiResult, setAiResult] = useState<AiReservationPipelineResult | null>(null);
  const [useFormDatesWithAi, setUseFormDatesWithAi] = useState(false);

  // Explicit Booking Confirmation Drawer
  const [selectedRoom, setSelectedRoom] = useState<{
    roomId: string;
    roomLabel: string;
    roomTypeName: string;
    bedConfiguration: string;
    floor: number;
    wing: string;
    viewType: string;
    heroImage: string;
    checkIn: string;
    checkOut: string;
    adultsCount: number;
    childrenCount: number;
    aiRunId: string | null;
  } | null>(null);
  const [specialRequests, setSpecialRequests] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [confirmedReservation, setConfirmedReservation] = useState<ReservationRecord | null>(null);

  const calendarRange: DateRange | undefined =
    checkInDate && checkOutDate
      ? { from: parseISO(checkInDate), to: parseISO(checkOutDate) }
      : undefined;

  async function runDirectSearch(overrides?: {
    checkIn?: string;
    checkOut?: string;
    typeId?: string;
  }) {
    const cIn = overrides?.checkIn ?? checkInDate;
    const cOut = overrides?.checkOut ?? checkOutDate;
    const rType = overrides?.typeId !== undefined ? overrides.typeId : roomTypeId;

    setDirectLoading(true);
    setDirectError("");
    try {
      const qs = new URLSearchParams({
        checkIn: cIn,
        checkOut: cOut,
        adults: String(adults),
        children: String(children),
        ...(rType ? { roomTypeId: rType } : {}),
        ...(quietPreferred ? { quiet: "true" } : {}),
        ...(highFloorPreferred ? { highFloor: "true" } : {}),
        ...(accessibleRequired ? { accessible: "true" } : {}),
      });
      const res = await fetch(`/api/rooms/availability?${qs.toString()}`);
      const data = (await res.json()) as {
        error?: string;
        availableRooms?: AvailableRoomDto[];
        alternatives?: AlternativeAvailability[];
      };
      if (!res.ok) {
        setDirectError(data.error ?? "Unable to search availability.");
        setDirectRooms([]);
        setDirectAlternatives([]);
        return;
      }
      setDirectRooms(data.availableRooms ?? []);
      setDirectAlternatives(data.alternatives ?? []);
    } catch {
      setDirectError("Could not reach the availability engine. Please try again.");
    } finally {
      setDirectLoading(false);
    }
  }

  useEffect(() => {
    if (initialMode !== "direct") return;
    let active = true;
    const qs = new URLSearchParams({
      checkIn: initialCheckIn,
      checkOut: initialCheckOut,
      adults: String(initialAdults),
      children: String(initialChildren),
      ...(initialRoomTypeId ? { roomTypeId: initialRoomTypeId } : {}),
    });
    fetch(`/api/rooms/availability?${qs.toString()}`)
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }: { ok: boolean; data: { error?: string; availableRooms?: AvailableRoomDto[]; alternatives?: AlternativeAvailability[] } }) => {
        if (!active) return;
        if (!ok) {
          setDirectError(data.error ?? "Unable to search availability.");
          setDirectRooms([]);
          setDirectAlternatives([]);
          return;
        }
        setDirectRooms(data.availableRooms ?? []);
        setDirectAlternatives(data.alternatives ?? []);
      })
      .catch(() => {
        if (active) setDirectError("Could not reach the availability engine. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [initialMode, initialCheckIn, initialCheckOut, initialAdults, initialChildren, initialRoomTypeId]);

  async function runAiSearch(e?: FormEvent, customOverrides?: { checkInDate?: string; checkOutDate?: string }) {
    e?.preventDefault();
    if (!prompt.trim() || prompt.trim().length < 3) {
      setAiError("Describe your ideal stay, dates, guest count, or room preferences.");
      return;
    }

    setAiLoading(true);
    setAiError("");
    try {
      const res = await fetch("/api/reservations/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          sessionId,
          ...(customOverrides?.checkInDate || useFormDatesWithAi
            ? {
                checkInDate: customOverrides?.checkInDate ?? checkInDate,
                checkOutDate: customOverrides?.checkOutDate ?? checkOutDate,
                adults,
                children,
              }
            : {}),
        }),
      });
      const data = (await res.json()) as AiReservationPipelineResult & { error?: string };
      if (!res.ok) {
        setAiError(data.error ?? "AI reservation assistant could not complete your request.");
        return;
      }
      setAiResult(data);
      if (data.sessionId) setSessionId(data.sessionId);
      if (data.extracted.checkInDate) setCheckInDate(data.extracted.checkInDate);
      if (data.extracted.checkOutDate) setCheckOutDate(data.extracted.checkOutDate);
      if (data.extracted.adults) setAdults(data.extracted.adults);
      if (typeof data.extracted.children === "number") setChildren(data.extracted.children);
    } catch {
      setAiError("Network interruption while contacting the AI assistant. You can switch to Direct Search anytime.");
    } finally {
      setAiLoading(false);
    }
  }

  async function handleConfirmBooking(e: FormEvent) {
    e.preventDefault();
    if (!selectedRoom || confirming) return;
    setConfirming(true);
    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: selectedRoom.roomId,
          checkInDate: selectedRoom.checkIn,
          checkOutDate: selectedRoom.checkOut,
          adults: selectedRoom.adultsCount,
          children: selectedRoom.childrenCount,
          specialRequests: specialRequests.trim() || null,
          aiRunId: selectedRoom.aiRunId,
          paymentMode: "pay_at_property_demo",
        }),
      });
      const data = (await res.json()) as { reservation?: ReservationRecord; error?: string };
      if (!res.ok || !data.reservation) {
        toast.error(data.error ?? "Could not complete your reservation.");
        return;
      }
      setConfirmedReservation(data.reservation);
      setSelectedRoom(null);
      setSpecialRequests("");
      toast.success(`Reservation ${data.reservation.bookingReference} confirmed!`);
      if (mode === "direct") void runDirectSearch();
    } catch {
      toast.error("Connection error while confirming your booking.");
    } finally {
      setConfirming(false);
    }
  }

  function openConfirmationFromAi(rec: AiRoomRecommendation) {
    setSelectedRoom({
      roomId: rec.roomId,
      roomLabel: rec.roomLabel,
      roomTypeName: rec.roomTypeName,
      bedConfiguration: rec.bedConfiguration,
      floor: rec.floor,
      wing: rec.wing,
      viewType: rec.viewType,
      heroImage: rec.heroImage,
      checkIn: aiResult?.extracted.checkInDate ?? checkInDate,
      checkOut: aiResult?.extracted.checkOutDate ?? checkOutDate,
      adultsCount: aiResult?.extracted.adults ?? adults,
      childrenCount: aiResult?.extracted.children ?? children,
      aiRunId: aiResult?.runId ?? null,
    });
  }

  function openConfirmationFromDirect(room: AvailableRoomDto) {
    setSelectedRoom({
      roomId: room.roomId,
      roomLabel: room.roomLabel,
      roomTypeName: room.roomTypeName,
      bedConfiguration: room.bedConfiguration,
      floor: room.floor,
      wing: room.wing,
      viewType: room.viewType,
      heroImage: room.heroImage,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      adultsCount: adults,
      childrenCount: children,
      aiRunId: null,
    });
  }

  return (
    <div className="space-y-8">
      {/* Confirmation Success Banner */}
      <AnimatePresence>
        {confirmedReservation && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="elaris-card border-[#5FB889]/50 bg-[#0E1813] p-6 sm:p-8 space-y-4"
            role="status"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <CheckCircle2 size={26} className="text-[#5FB889] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#5FB889] font-semibold">
                    Reservation Confirmed
                  </p>
                  <h2 className="elaris-serif text-3xl text-[#F8F4E9] mt-0.5">
                    Booking Reference: {confirmedReservation.bookingReference}
                  </h2>
                  <p className="text-sm text-[#D8D1C3] mt-1">
                    {confirmedReservation.roomTypeName} ({confirmedReservation.roomLabel}, Floor {confirmedReservation.floor}) ·{" "}
                    {confirmedReservation.checkInDate} → {confirmedReservation.checkOutDate} ({confirmedReservation.nights}{" "}
                    {confirmedReservation.nights === 1 ? "night" : "nights"}) · {confirmedReservation.adults} adult(s)
                    {confirmedReservation.children > 0 ? `, ${confirmedReservation.children} child(ren)` : ""}
                  </p>
                  <p className="text-xs text-[#A89F8E] mt-2">
                    Payment mode: Demonstration / Pay at Property (no online charge). Front Desk will record your check-in on arrival.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmedReservation(null)}
                aria-label="Dismiss confirmation"
                className="text-[#A89F8E] hover:text-[#F8F4E9]"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link href="/guest/bookings" className="elaris-btn-gold text-sm">
                View in My Bookings <ArrowRight size={15} />
              </Link>
              <Link href="/guest" className="elaris-btn-outline text-sm">
                Go to Guest Portal
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Reservation search mode"
          className="inline-flex rounded-md border border-[#D4AF37]/30 bg-[#111110] p-1 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "ai"}
            onClick={() => setMode("ai")}
            className={`relative px-4 py-2.5 rounded text-sm font-medium transition-colors inline-flex items-center gap-2 ${
              mode === "ai" ? "bg-[#D4AF37] text-[#0D0D0D]" : "text-[#D8D1C3] hover:text-[#F8F4E9]"
            }`}
          >
            <Sparkles size={15} />
            AI Reservation Concierge
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "direct"}
            onClick={() => {
              setMode("direct");
              if (directRooms === null) void runDirectSearch();
            }}
            className={`relative px-4 py-2.5 rounded text-sm font-medium transition-colors inline-flex items-center gap-2 ${
              mode === "direct" ? "bg-[#D4AF37] text-[#0D0D0D]" : "text-[#D8D1C3] hover:text-[#F8F4E9]"
            }`}
          >
            <Search size={15} />
            Direct Date Search
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowCalendar((v) => !v)}
          className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-[#E8CF91] border border-[#D4AF37]/35 rounded px-3.5 py-2 hover:bg-[#D4AF37]/10 transition-colors"
        >
          <Calendar size={14} />
          {showCalendar ? "Hide Date Calendar" : "Interactive Date Picker"}
        </button>
      </div>

      {/* Collapsible Interactive React DayPicker Calendar */}
      <AnimatePresence>
        {showCalendar && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="elaris-card elaris-daypicker p-5 border-[#D4AF37]/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <DayPicker
                mode="range"
                selected={calendarRange}
                disabled={{ before: parseISO(todayIso) }}
                onSelect={(range) => {
                  if (range?.from) setCheckInDate(format(range.from, "yyyy-MM-dd"));
                  if (range?.to) setCheckOutDate(format(range.to, "yyyy-MM-dd"));
                }}
              />
              <div className="space-y-3 text-sm max-w-xs">
                <p className="text-xs uppercase tracking-[0.2em] text-[#C9A96E]">Selected Stay Window</p>
                <p className="elaris-serif text-2xl text-[#F8F4E9]">
                  {checkInDate} → {checkOutDate}
                </p>
                <p className="text-xs text-[#A89F8E]">
                  Pick your arrival and departure dates directly on the calendar, then search availability or apply them to your AI request.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowCalendar(false);
                    if (mode === "direct") void runDirectSearch();
                    else setUseFormDatesWithAi(true);
                  }}
                  className="elaris-btn-gold text-xs"
                >
                  Apply Dates
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ==================================================================
          AI RESERVATION CONCIERGE PANEL
          ================================================================== */}
      {mode === "ai" && (
        <div className="space-y-6">
          <form onSubmit={runAiSearch} className="elaris-card border-[#D4AF37]/30 p-6 sm:p-8 space-y-5">
            <div className="space-y-2">
              <label htmlFor="ai-res-prompt" className="block elaris-serif text-2xl sm:text-3xl text-[#F8F4E9]">
                Describe your ideal stay in English, Urdu, or Roman Urdu
              </label>
              <p className="text-xs sm:text-sm text-[#A89F8E]">
                Our Level 3 AI extracts your preferences, verifies real room inventory in PostgreSQL, and explains every recommendation. Never invents rooms or availability.
              </p>
            </div>

            <textarea
              id="ai-res-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. I need a quiet room for two adults from 2026-12-20 to 2026-12-23, preferably on a higher floor with a king-size bed."
              className="elaris-textarea text-sm sm:text-base"
            />

            <div className="space-y-2">
              <p className="text-[0.7rem] uppercase tracking-[0.18em] text-[#C9A96E]">Try an example request</p>
              <div className="flex flex-wrap gap-2">
                {EXAMPLE_PROMPTS.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => setPrompt(ex)}
                    className="text-left text-xs rounded border border-white/15 bg-[#0D0D0D] px-3 py-1.5 text-[#D8D1C3] hover:border-[#D4AF37]/60 hover:text-[#E8CF91] transition-colors"
                  >
                    {ex.length > 74 ? `${ex.slice(0, 74)}…` : ex}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 space-y-3">
              <label className="inline-flex items-center gap-2.5 text-xs text-[#D8D1C3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useFormDatesWithAi}
                  onChange={(e) => setUseFormDatesWithAi(e.target.checked)}
                  className="accent-[#D4AF37] h-4 w-4"
                />
                Include explicit date &amp; guest overrides ({checkInDate} → {checkOutDate}, {adults}A / {children}C)
              </label>

              {useFormDatesWithAi && (
                <div className="grid gap-3 sm:grid-cols-4 pt-1">
                  <div>
                    <label htmlFor="ai-in" className="block text-[0.68rem] uppercase tracking-[0.15em] text-[#C9A96E] mb-1">Check-in</label>
                    <input id="ai-in" type="date" value={checkInDate} min={todayIso} onChange={(e) => setCheckInDate(e.target.value)} className="elaris-input text-xs" />
                  </div>
                  <div>
                    <label htmlFor="ai-out" className="block text-[0.68rem] uppercase tracking-[0.15em] text-[#C9A96E] mb-1">Checkout</label>
                    <input id="ai-out" type="date" value={checkOutDate} min={checkInDate} onChange={(e) => setCheckOutDate(e.target.value)} className="elaris-input text-xs" />
                  </div>
                  <div>
                    <label htmlFor="ai-adults" className="block text-[0.68rem] uppercase tracking-[0.15em] text-[#C9A96E] mb-1">Adults</label>
                    <select id="ai-adults" value={adults} onChange={(e) => setAdults(Number(e.target.value))} className="elaris-select text-xs">
                      {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ai-children" className="block text-[0.68rem] uppercase tracking-[0.15em] text-[#C9A96E] mb-1">Children</label>
                    <select id="ai-children" value={children} onChange={(e) => setChildren(Number(e.target.value))} className="elaris-select text-xs">
                      {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {aiError && (
              <p className="rounded border border-[#E26D5C]/50 bg-[#E26D5C]/10 px-4 py-3 text-xs text-[#F2B5AC] flex items-center gap-2" role="alert">
                <AlertCircle size={15} className="shrink-0" />
                {aiError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4">
              <button type="submit" disabled={aiLoading} className="elaris-btn-gold">
                {aiLoading ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                <span>{aiLoading ? "Checking live inventory with AI…" : "Find My Ideal Suite"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("direct");
                  void runDirectSearch();
                }}
                className="text-xs text-[#A89F8E] hover:text-[#E8CF91] underline underline-offset-4"
              >
                Or browse all available rooms without AI
              </button>
            </div>
          </form>

          {/* AI Results Display */}
          {aiResult && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
              aria-live="polite"
            >
              {/* AI Provenance / Fallback Banner */}
              <div
                className={`rounded-md border p-4 flex flex-wrap items-center justify-between gap-3 text-xs ${
                  aiResult.mode === "ai"
                    ? "border-[#D4AF37]/30 bg-[#141310] text-[#D8D1C3]"
                    : "border-amber-500/40 bg-amber-950/30 text-amber-200"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#E8CF91]">
                      {aiResult.mode === "ai" ? "AI Concierge Verified" : "Non-AI Deterministic Fallback"}
                    </span>
                    <span>·</span>
                    <span>Model: {aiResult.modelName}</span>
                    <span>·</span>
                    <span>Prompt {aiResult.promptVersion}</span>
                    <span>·</span>
                    <span>Retrieval: {aiResult.retrievalMode}</span>
                    <span>·</span>
                    <span>{aiResult.latencyMs} ms</span>
                  </div>
                  <p className="text-[#A89F8E]">{aiResult.fallbackReason ?? aiResult.summaryNote}</p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {aiResult.extracted.checkInDate && aiResult.extracted.checkOutDate && (
                    <span className="rounded bg-[#0D0D0D] border border-white/15 px-2.5 py-1 text-[#F8F4E9]">
                      {aiResult.extracted.checkInDate} → {aiResult.extracted.checkOutDate}
                    </span>
                  )}
                  <span className="rounded bg-[#0D0D0D] border border-white/15 px-2.5 py-1 text-[#F8F4E9]">
                    {aiResult.extracted.adults ?? adults}A / {aiResult.extracted.children ?? children}C
                  </span>
                  {aiResult.extracted.quietPreferred && (
                    <span className="rounded bg-[#D4AF37]/15 border border-[#D4AF37]/35 px-2.5 py-1 text-[#E8CF91]">Quiet</span>
                  )}
                  {aiResult.extracted.floorPreference === "high" && (
                    <span className="rounded bg-[#D4AF37]/15 border border-[#D4AF37]/35 px-2.5 py-1 text-[#E8CF91]">High Floor</span>
                  )}
                </div>
              </div>

              {/* Clarification Prompt (e.g. missing dates) */}
              {aiResult.status === "clarification_needed" && aiResult.clarifyingQuestion && (
                <div className="elaris-card border-[#D4AF37]/45 p-6 space-y-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#C9A96E]">Concierge Clarification Needed</p>
                  <p className="elaris-serif text-2xl text-[#F8F4E9]">{aiResult.clarifyingQuestion}</p>
                  <div className="grid gap-3 sm:grid-cols-3 pt-2">
                    <div>
                      <label htmlFor="clarify-in" className="block text-[0.7rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1">Check-in Date</label>
                      <input id="clarify-in" type="date" value={checkInDate} min={todayIso} onChange={(e) => setCheckInDate(e.target.value)} className="elaris-input text-sm" />
                    </div>
                    <div>
                      <label htmlFor="clarify-out" className="block text-[0.7rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1">Checkout Date</label>
                      <input id="clarify-out" type="date" value={checkOutDate} min={checkInDate} onChange={(e) => setCheckOutDate(e.target.value)} className="elaris-input text-sm" />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => {
                          setUseFormDatesWithAi(true);
                          void runAiSearch(undefined, { checkInDate, checkOutDate });
                        }}
                        className="elaris-btn-gold w-full text-sm"
                      >
                        Check Live Availability
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Verified No-Availability Alternatives */}
              {aiResult.status === "no_availability" && (
                <div className="elaris-card border-[#D4AF37]/35 p-6 space-y-4">
                  <h3 className="elaris-serif text-2xl text-[#F8F4E9]">No Exact Match Available on Those Dates</h3>
                  <p className="text-sm text-[#D8D1C3]">{aiResult.clarifyingQuestion ?? aiResult.summaryNote}</p>
                  {aiResult.alternatives.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-3 pt-2">
                      {aiResult.alternatives.map((alt, i) => (
                        <button
                          key={`${alt.checkInDate}-${i}`}
                          type="button"
                          onClick={() => {
                            setCheckInDate(alt.checkInDate);
                            setCheckOutDate(alt.checkOutDate);
                            setUseFormDatesWithAi(true);
                            void runAiSearch(undefined, { checkInDate: alt.checkInDate, checkOutDate: alt.checkOutDate });
                          }}
                          className="text-left rounded border border-[#D4AF37]/35 bg-[#0D0D0D] p-4 hover:border-[#D4AF37] transition-colors space-y-1"
                        >
                          <p className="text-xs uppercase tracking-[0.16em] text-[#C9A96E]">Verified Alternative</p>
                          <p className="text-sm font-medium text-[#F8F4E9]">{alt.label}</p>
                          <p className="text-xs text-[#A89F8E]">Includes {alt.sampleRoomTypeName}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Ranked Grounded Recommendations */}
              {aiResult.recommendations.length > 0 && (
                <div className="grid gap-6 md:grid-cols-2">
                  {aiResult.recommendations.map((rec, idx) => (
                    <article key={rec.roomId} className="elaris-card elaris-card-hover overflow-hidden flex flex-col">
                      <div className="relative aspect-[16/9]">
                        <Image src={rec.heroImage} alt={rec.roomTypeName} fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover" />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0D] via-transparent to-transparent" />
                        <div className="absolute top-3 left-3 flex gap-2">
                          <span className="rounded bg-[#D4AF37] px-2.5 py-1 text-xs font-semibold text-[#0D0D0D]">
                            #{idx + 1} · {rec.fitScore}% Fit
                          </span>
                          <span className="rounded bg-[#0D0D0D]/85 border border-[#5FB889]/50 px-2.5 py-1 text-xs text-[#5FB889]">
                            Verified Available
                          </span>
                        </div>
                      </div>

                      <div className="p-6 flex flex-col flex-1 space-y-4">
                        <div>
                          <p className="text-xs uppercase tracking-[0.18em] text-[#C9A96E]">
                            {rec.roomLabel} · Floor {rec.floor} · {rec.wing}
                          </p>
                          <h3 className="elaris-serif text-2xl text-[#F8F4E9] mt-0.5">{rec.headline}</h3>
                          <p className="text-sm text-[#D8D1C3] mt-2 leading-relaxed">{rec.explanation}</p>
                        </div>

                        <div className="flex flex-wrap gap-2 text-xs text-[#A89F8E]">
                          <span className="inline-flex items-center gap-1"><BedDouble size={13} className="text-[#D4AF37]" /> {rec.bedConfiguration}</span>
                          <span className="inline-flex items-center gap-1"><Users size={13} className="text-[#D4AF37]" /> Max {rec.maxOccupancy}</span>
                          {rec.isQuietZone && <span className="inline-flex items-center gap-1 text-[#E8CF91]"><VolumeX size={13} /> Quiet Zone</span>}
                          {rec.isAccessible && <span className="inline-flex items-center gap-1 text-[#E8CF91]"><Accessibility size={13} /> Accessible</span>}
                        </div>

                        {rec.matchedPreferences.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[0.68rem] uppercase tracking-[0.16em] text-[#5FB889]">Matched Preferences</p>
                            <ul className="space-y-1 text-xs text-[#D8D1C3]">
                              {rec.matchedPreferences.map((m) => (
                                <li key={m} className="flex items-start gap-1.5">
                                  <Check size={13} className="text-[#5FB889] mt-0.5 shrink-0" />
                                  <span>{m}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {rec.tradeoffs.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[0.68rem] uppercase tracking-[0.16em] text-[#C9A96E]">Honest Tradeoffs</p>
                            <p className="text-xs text-[#A89F8E]">{rec.tradeoffs.join(" · ")}</p>
                          </div>
                        )}

                        <div className="mt-auto pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                          <Link href={`/rooms/${rec.roomTypeSlug}`} className="text-xs text-[#C9A96E] hover:text-[#E8CF91]">
                            Suite Details
                          </Link>
                          <button
                            type="button"
                            onClick={() => openConfirmationFromAi(rec)}
                            className="elaris-btn-gold text-xs"
                          >
                            Select &amp; Confirm Stay <ArrowRight size={14} />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </div>
      )}

      {/* ==================================================================
          DIRECT DETERMINISTIC SEARCH PANEL (Zero AI Dependency)
          ================================================================== */}
      {mode === "direct" && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runDirectSearch();
            }}
            className="elaris-card border-[#D4AF37]/25 p-6 space-y-5"
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="dir-in" className="block text-[0.7rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">Check-in</label>
                <input id="dir-in" type="date" value={checkInDate} min={todayIso} onChange={(e) => setCheckInDate(e.target.value)} required className="elaris-input text-sm" />
              </div>
              <div>
                <label htmlFor="dir-out" className="block text-[0.7rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">Checkout</label>
                <input id="dir-out" type="date" value={checkOutDate} min={checkInDate} onChange={(e) => setCheckOutDate(e.target.value)} required className="elaris-input text-sm" />
              </div>
              <div>
                <label htmlFor="dir-adults" className="block text-[0.7rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">Adults</label>
                <select id="dir-adults" value={adults} onChange={(e) => setAdults(Number(e.target.value))} className="elaris-select text-sm">
                  {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} {n === 1 ? "Adult" : "Adults"}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="dir-children" className="block text-[0.7rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">Children</label>
                <select id="dir-children" value={children} onChange={(e) => setChildren(Number(e.target.value))} className="elaris-select text-sm">
                  {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="dir-type" className="block text-[0.7rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">Suite Category</label>
                <select id="dir-type" value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)} className="elaris-select text-sm">
                  <option value="">All Categories</option>
                  {roomTypes.map((rt) => <option key={rt.id} value={rt.id}>{rt.name}</option>)}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
              <div className="flex flex-wrap gap-5 text-xs text-[#D8D1C3]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={quietPreferred} onChange={(e) => setQuietPreferred(e.target.checked)} className="accent-[#D4AF37]" />
                  Prioritize Quiet Wing
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={highFloorPreferred} onChange={(e) => setHighFloorPreferred(e.target.checked)} className="accent-[#D4AF37]" />
                  Prioritize Higher Floors
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={accessibleRequired} onChange={(e) => setAccessibleRequired(e.target.checked)} className="accent-[#D4AF37]" />
                  Step-Free Accessible Only
                </label>
              </div>

              <button type="submit" disabled={directLoading} className="elaris-btn-gold text-sm">
                {directLoading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
                <span>{directLoading ? "Checking PostgreSQL…" : "Search Real-Time Availability"}</span>
              </button>
            </div>
          </form>

          {directError && (
            <p className="rounded border border-[#E26D5C]/50 bg-[#E26D5C]/10 px-4 py-3 text-xs text-[#F2B5AC]" role="alert">
              {directError}
            </p>
          )}

          {directRooms !== null && directRooms.length === 0 && !directError && (
            <div className="elaris-card p-7 space-y-4">
              <h3 className="elaris-serif text-2xl text-[#F8F4E9]">No Rooms Match Those Exact Filters</h3>
              <p className="text-sm text-[#A89F8E]">
                All matching suites are reserved or under maintenance for {checkInDate} → {checkOutDate}.
              </p>
              {directAlternatives.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-3 pt-2">
                  {directAlternatives.map((alt, i) => (
                    <button
                      key={`${alt.checkInDate}-${i}`}
                      type="button"
                      onClick={() => {
                        setCheckInDate(alt.checkInDate);
                        setCheckOutDate(alt.checkOutDate);
                        if (alt.kind === "other_room_type") setRoomTypeId("");
                        void runDirectSearch({
                          checkIn: alt.checkInDate,
                          checkOut: alt.checkOutDate,
                          typeId: alt.kind === "other_room_type" ? "" : roomTypeId,
                        });
                      }}
                      className="text-left rounded border border-[#D4AF37]/35 bg-[#0D0D0D] p-4 hover:border-[#D4AF37] transition-colors space-y-1"
                    >
                      <p className="text-xs uppercase tracking-[0.16em] text-[#C9A96E]">Available Alternative</p>
                      <p className="text-sm font-medium text-[#F8F4E9]">{alt.label}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {directRooms && directRooms.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs uppercase tracking-[0.18em] text-[#C9A96E]">
                {directRooms.length} Available {directRooms.length === 1 ? "Room" : "Rooms"} for {checkInDate} → {checkOutDate}
              </p>
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {directRooms.map((room) => (
                  <article key={room.roomId} className="elaris-card elaris-card-hover overflow-hidden flex flex-col">
                    <div className="relative aspect-[16/10]">
                      <Image src={room.heroImage} alt={room.roomTypeName} fill sizes="(max-width: 768px) 100vw, 33vw" className="object-cover" />
                      <span className="absolute top-3 left-3 rounded bg-[#0D0D0D]/85 border border-[#5FB889]/50 px-2.5 py-1 text-xs text-[#5FB889]">
                        Available · {room.roomLabel}
                      </span>
                    </div>
                    <div className="p-5 flex flex-col flex-1 space-y-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.16em] text-[#C9A96E]">
                          Floor {room.floor} · {room.wing} · {room.viewType}
                        </p>
                        <h3 className="elaris-serif text-2xl text-[#F8F4E9]">{room.roomTypeName}</h3>
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs text-[#D8D1C3]">
                        <span>{room.bedConfiguration}</span>
                        <span>·</span>
                        <span>Max {room.maxOccupancy}</span>
                        <span>·</span>
                        <span>{room.sizeSqm} m²</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {room.isQuietZone && <span className="text-[0.7rem] rounded bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2 py-0.5 text-[#E8CF91]">Quiet Zone</span>}
                        {room.isAccessible && <span className="text-[0.7rem] rounded bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2 py-0.5 text-[#E8CF91]">Accessible</span>}
                      </div>
                      <p className="text-[0.72rem] text-[#8C734A]">{room.rateNotice}</p>
                      <div className="mt-auto pt-3 border-t border-white/10 flex items-center justify-between">
                        <Link href={`/rooms/${room.roomTypeSlug}`} className="text-xs text-[#C9A96E] hover:text-[#E8CF91]">
                          Details
                        </Link>
                        <button type="button" onClick={() => openConfirmationFromDirect(room)} className="elaris-btn-gold text-xs">
                          Reserve Room
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================
          EXPLICIT RESERVATION CONFIRMATION MODAL
          ================================================================== */}
      <AnimatePresence>
        {selectedRoom && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-booking-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="w-full max-w-lg rounded-md border border-[#D4AF37]/45 bg-[#121210] p-6 sm:p-7 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#C9A96E]">Explicit Guest Confirmation</p>
                  <h2 id="confirm-booking-title" className="elaris-serif text-3xl text-[#F8F4E9] mt-0.5">
                    {selectedRoom.roomTypeName}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRoom(null)}
                  aria-label="Close confirmation dialog"
                  className="text-[#A89F8E] hover:text-[#F8F4E9]"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="rounded border border-white/10 bg-[#0B0B0B] p-4 space-y-2 text-sm text-[#D8D1C3]">
                <p><strong className="text-[#F8F4E9]">Assigned Room:</strong> {selectedRoom.roomLabel} (Floor {selectedRoom.floor}, {selectedRoom.wing})</p>
                <p><strong className="text-[#F8F4E9]">Stay Dates:</strong> {selectedRoom.checkIn} → {selectedRoom.checkOut}</p>
                <p><strong className="text-[#F8F4E9]">Guests:</strong> {selectedRoom.adultsCount} adult(s), {selectedRoom.childrenCount} child(ren)</p>
                <p><strong className="text-[#F8F4E9]">Bed &amp; View:</strong> {selectedRoom.bedConfiguration} · {selectedRoom.viewType}</p>
                <p className="text-xs text-[#C9A96E] pt-1 flex items-center gap-1.5">
                  <ShieldCheck size={14} />
                  Demonstration booking — Pay at Property (no online payment card required).
                </p>
              </div>

              {!guest ? (
                <div className="space-y-4">
                  <p className="text-sm text-[#D8D1C3]">
                    Please sign in to your Élaris Guest Account (or register in 15 seconds) so your booking reference,
                    notifications, and future stay records stay private and secure.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      href={`/guest/login?next=${encodeURIComponent(`/reserve?checkIn=${selectedRoom.checkIn}&checkOut=${selectedRoom.checkOut}&adults=${selectedRoom.adultsCount}&children=${selectedRoom.childrenCount}`)}`}
                      className="elaris-btn-gold flex-1"
                    >
                      Guest Sign In
                    </Link>
                    <Link
                      href={`/guest/register?next=${encodeURIComponent(`/reserve?checkIn=${selectedRoom.checkIn}&checkOut=${selectedRoom.checkOut}&adults=${selectedRoom.adultsCount}&children=${selectedRoom.childrenCount}`)}`}
                      className="elaris-btn-outline flex-1"
                    >
                      Create Guest Account
                    </Link>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleConfirmBooking} className="space-y-4">
                  <div className="text-xs text-[#A89F8E]">
                    Booking as <strong className="text-[#F8F4E9]">{guest.name}</strong> ({guest.email})
                  </div>
                  <div>
                    <label htmlFor="special-req" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
                      Optional Special Requests
                    </label>
                    <textarea
                      id="special-req"
                      rows={3}
                      value={specialRequests}
                      onChange={(e) => setSpecialRequests(e.target.value)}
                      maxLength={1000}
                      placeholder="e.g. Late arrival around 21:00, hypoallergenic pillows (do not enter payment card or passport numbers)."
                      className="elaris-textarea text-sm"
                    />
                  </div>
                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={() => setSelectedRoom(null)} className="elaris-btn-outline text-sm">
                      Cancel
                    </button>
                    <button type="submit" disabled={confirming} className="elaris-btn-gold text-sm">
                      {confirming ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                      <span>{confirming ? "Verifying & Confirming…" : "Confirm Reservation"}</span>
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
