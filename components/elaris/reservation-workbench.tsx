"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Accessibility,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Calendar,
  Check,
  Clock,
  CreditCard,
  Loader2,
  Lock,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Users,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { DigitalReservationCard } from "@/components/elaris/digital-reservation-card";
import { SmartAvailabilityCalendar } from "@/components/elaris/smart-calendar";
import { ELARIS_SPRINGS } from "@/lib/motion/springs";
import { formatMoney } from "@/lib/pricing/money";
import type { StayPriceQuote } from "@/lib/pricing/engine";
import type { EvaluatedPromotion } from "@/lib/promotions/engine";
import type { PaymentMethodId, PaymentTransactionRecord } from "@/lib/payments/gateway";
import type { AiReservationPipelineResult, AiRoomRecommendation } from "@/lib/reservations/ai-engine";
import type { AlternativeAvailability, ReservationRecord, RoomTypeRecord } from "@/lib/reservations/engine";
import type { ReservationHoldRecord } from "@/lib/reservations/holds";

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
  priceQuote?: StayPriceQuote | null;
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
  initialPromoCode?: string;
  hasExplicitSearch?: boolean;
}

const BOOKING_STEPS = [
  { id: 1, title: "Your Escape", short: "Escape" },
  { id: 2, title: "Your Suite", short: "Suite" },
  { id: 3, title: "Your Details", short: "Details" },
  { id: 4, title: "Your Benefits", short: "Benefits" },
  { id: 5, title: "Secure Payment", short: "Payment" },
  { id: 6, title: "Your Stay Awaits", short: "Confirmed" },
] as const;

const EXAMPLE_PROMPTS = [
  "I want a quiet high-floor room for 2 adults from 2026-12-20 to 2026-12-23 with a king bed and any available offer.",
  "Find me an available family suite for 4 guests next weekend.",
  "Mujhe 2 logon ke liye 2026-12-22 se 2026-12-25 tak 3 nights ke liye upar wale floor par khamosh kamra chahiye.",
  "I can travel one day earlier if it gives better availability from 2026-12-26 to 2026-12-28 for 2 adults.",
];

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethodId;
  title: string;
  subtitle: string;
  badge: string;
  maskedSample: string;
}> = [
  {
    id: "pay_at_property_demo",
    title: "Pay at Property (Demonstration)",
    subtitle: "Zero online charge · Settle directly at the Élaris Front Desk upon arrival.",
    badge: "No Online Charge",
    maskedSample: "Pay at Property (Demo)",
  },
  {
    id: "safepay_sandbox_card",
    title: "Visa / Mastercard Hosted Checkout (Sandbox)",
    subtitle: "Tokenized hosted checkout mirroring SBP-regulated Safepay/PayFast · Unlocks CARD10.",
    badge: "Sandbox · CARD10",
    maskedSample: "Sandbox Visa •••• 4242",
  },
  {
    id: "safepay_sandbox_wallet",
    title: "JazzCash / Easypaisa Digital Wallet (Sandbox)",
    subtitle: "Hosted Pakistan mobile wallet test confirmation via HMAC-signed webhook.",
    badge: "Pakistan Wallet",
    maskedSample: "JazzCash Sandbox •••• 0300",
  },
  {
    id: "safepay_sandbox_raast",
    title: "Raast Instant Bank Payment (Sandbox)",
    subtitle: "State Bank of Pakistan Raast instant transfer simulation (Test Mode).",
    badge: "Raast Instant",
    maskedSample: "Raast Instant Sandbox",
  },
];

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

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
  initialPromoCode = "",
  hasExplicitSearch = false,
}: ReservationWorkbenchProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(initialMode === "direct" && hasExplicitSearch ? 2 : 1);
  const [discoveryMode, setDiscoveryMode] = useState<"direct" | "ai">(initialMode);

  // Step 1 — Dates & Guest Preferences
  const [checkInDate, setCheckInDate] = useState(initialCheckIn);
  const [checkOutDate, setCheckOutDate] = useState(initialCheckOut);
  const [adults, setAdults] = useState(initialAdults);
  const [children, setChildren] = useState(initialChildren);
  const [roomTypeId, setRoomTypeId] = useState(initialRoomTypeId);
  const [quietPreferred, setQuietPreferred] = useState(false);
  const [highFloorPreferred, setHighFloorPreferred] = useState(false);
  const [accessibleRequired, setAccessibleRequired] = useState(false);

  // Direct Search State
  const [directLoading, setDirectLoading] = useState(false);
  const [directError, setDirectError] = useState("");
  const [directRooms, setDirectRooms] = useState<AvailableRoomDto[] | null>(null);
  const [directAlternatives, setDirectAlternatives] = useState<AlternativeAvailability[]>([]);

  // AI Concierge State
  const [prompt, setPrompt] = useState(initialPrompt);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiResult, setAiResult] = useState<AiReservationPipelineResult | null>(null);
  const [useFormDatesWithAi, setUseFormDatesWithAi] = useState(false);

  // Selected Suite & Active Temporary Hold (Steps 3–5)
  const [hold, setHold] = useState<ReservationHoldRecord | null>(null);
  const [holdRemainingSec, setHoldRemainingSec] = useState<number>(0);
  const [holdBusy, setHoldBusy] = useState(false);
  const [authPromptRoom, setAuthPromptRoom] = useState<{
    roomTypeName: string;
    roomLabel: string;
    checkIn: string;
    checkOut: string;
  } | null>(null);

  // Step 3 — Guest Details
  const [specialRequests, setSpecialRequests] = useState("");

  // Step 4 — Offers & Pricing
  const [promoCodeInput, setPromoCodeInput] = useState(initialPromoCode);
  const [evaluatedPromos, setEvaluatedPromos] = useState<EvaluatedPromotion[]>([]);
  const [loadedPromoKey, setLoadedPromoKey] = useState<string>("");
  const [applyingPromo, setApplyingPromo] = useState(false);

  // Step 5 — Hosted Sandbox Payment
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>("pay_at_property_demo");
  const [paymentSession, setPaymentSession] = useState<PaymentTransactionRecord | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const promoFetchKey = hold && (step === 4 || step === 5) ? `${hold.id}|${paymentMethod}` : "";
  const loadingPromos = Boolean(promoFetchKey && loadedPromoKey !== promoFetchKey);

  // Step 6 — Authoritative Confirmed Reservation
  const [confirmedReservation, setConfirmedReservation] = useState<ReservationRecord | null>(null);

  // Smoothly scroll guided step transitions into view so Step 3–6 headers & Digital Pass are always centered cleanly
  useEffect(() => {
    if (step >= 3 && typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [step]);

  // Real hold countdown synchronized strictly with PostgreSQL `hold.expiresAt`
  useEffect(() => {
    if (!hold || step === 6) return;
    const sync = () => {
      const rem = Math.max(0, Math.floor((new Date(hold.expiresAt).getTime() - Date.now()) / 1000));
      setHoldRemainingSec(rem);
      if (rem === 0) {
        toast.error("Your temporary room hold expired and the suite was released. Please re-select your suite.");
        setHold(null);
        setPaymentSession(null);
        setStep(2);
      }
    };
    sync();
    const timer = setInterval(sync, 1000);
    return () => clearInterval(timer);
  }, [hold, step]);

  // Initial direct availability fetch when landing from homepage search bar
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

  // Load server-evaluated offers whenever hold is active on Step 4 or Step 5 (payment method affects CARD10!)
  useEffect(() => {
    if (!hold || !promoFetchKey) return;
    let active = true;
    const qs = new URLSearchParams({
      roomTypeId: hold.roomTypeId,
      checkIn: hold.checkInDate,
      checkOut: hold.checkOutDate,
      paymentMethod,
    });
    fetch(`/api/promotions?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { evaluatedPromotions?: EvaluatedPromotion[] } | null) => {
        if (!active || !data) return;
        setEvaluatedPromos(data.evaluatedPromotions ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadedPromoKey(promoFetchKey);
      });
    return () => {
      active = false;
    };
  }, [hold, paymentMethod, promoFetchKey]);

  async function runDirectSearch(overrides?: { checkIn?: string; checkOut?: string; typeId?: string; moveToStep2?: boolean }) {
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
      if (overrides?.moveToStep2 !== false) setStep(2);
    } catch {
      setDirectError("Could not reach the availability engine. Please try again.");
    } finally {
      setDirectLoading(false);
    }
  }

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
      if (data.recommendations.length > 0) setStep(2);
    } catch {
      setAiError("Network interruption while contacting the AI assistant. You can switch to Direct Date Search anytime.");
    } finally {
      setAiLoading(false);
    }
  }

  async function selectSuiteAndCreateHold(candidate: {
    roomId: string;
    roomLabel: string;
    roomTypeName: string;
    checkIn: string;
    checkOut: string;
    adultsCount: number;
    childrenCount: number;
    aiRunId: string | null;
    suggestedPromo?: string | null;
  }) {
    if (!guest) {
      setAuthPromptRoom({
        roomTypeName: candidate.roomTypeName,
        roomLabel: candidate.roomLabel,
        checkIn: candidate.checkIn,
        checkOut: candidate.checkOut,
      });
      return;
    }
    if (holdBusy) return;
    setHoldBusy(true);
    setPaymentError("");
    setPaymentSession(null);
    const chosenPromo = promoCodeInput.trim() || candidate.suggestedPromo || "";
    try {
      const res = await fetch("/api/reservations/holds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: candidate.roomId,
          checkInDate: candidate.checkIn,
          checkOutDate: candidate.checkOut,
          adults: candidate.adultsCount,
          children: candidate.childrenCount,
          specialRequests: specialRequests.trim() || null,
          promotionCode: chosenPromo || null,
          paymentMethod,
          aiRunId: candidate.aiRunId,
        }),
      });
      const data = (await res.json()) as { hold?: ReservationHoldRecord; error?: string };
      if (!res.ok || !data.hold) {
        toast.error(data.error ?? "This suite could not be placed on temporary hold.");
        return;
      }
      setHold(data.hold);
      setHoldRemainingSec(data.hold.remainingSeconds);
      if (data.hold.pricingQuote.appliedPromotion?.code) {
        setPromoCodeInput(data.hold.pricingQuote.appliedPromotion.code);
      }
      toast.success(`${data.hold.roomLabel} held exclusively for 15 minutes while you complete checkout.`);
      setStep(3);
    } catch {
      toast.error("Could not place temporary hold. Please retry.");
    } finally {
      setHoldBusy(false);
    }
  }

  async function applyOfferToHold(code: string | null, nextMethod?: PaymentMethodId) {
    if (!hold) return;
    setApplyingPromo(true);
    setPaymentSession(null);
    const trimmed = code?.trim() || null;
    if (trimmed) setPromoCodeInput(trimmed);
    try {
      const res = await fetch(`/api/reservations/holds/${hold.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          promotionCode: trimmed,
          paymentMethod: nextMethod ?? paymentMethod,
          specialRequests: specialRequests.trim() || null,
        }),
      });
      const data = (await res.json()) as { hold?: ReservationHoldRecord; error?: string };
      if (!res.ok || !data.hold) {
        toast.error(data.error ?? "Could not update hold pricing.");
        return;
      }
      setHold(data.hold);
      if (trimmed && data.hold.pricingQuote.promotionError) {
        toast.error(data.hold.pricingQuote.promotionError);
      } else if (data.hold.pricingQuote.appliedPromotion) {
        setPromoCodeInput(data.hold.pricingQuote.appliedPromotion.code);
        if (!nextMethod) toast.success(`Offer ${data.hold.pricingQuote.appliedPromotion.code} applied!`);
      } else if (!trimmed) {
        setPromoCodeInput("");
        if (!nextMethod) toast.info("Offer removed.");
      }
    } finally {
      setApplyingPromo(false);
    }
  }

  async function handleSelectPaymentMethod(nextMethod: PaymentMethodId) {
    setPaymentMethod(nextMethod);
    setPaymentSession(null);
    setPaymentError("");
    if (hold) {
      const activeCode = hold.pricingQuote.appliedPromotion?.code || promoCodeInput.trim() || null;
      await applyOfferToHold(activeCode, nextMethod);
    }
  }

  async function handleConfirmPayAtProperty() {
    if (!hold || paymentBusy) return;
    setPaymentBusy(true);
    setPaymentError("");
    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: hold.roomId,
          checkInDate: hold.checkInDate,
          checkOutDate: hold.checkOutDate,
          adults: hold.adults,
          children: hold.children,
          specialRequests: specialRequests.trim() || null,
          aiRunId: hold.aiRunId,
          promotionCode: hold.pricingQuote.appliedPromotion?.code ?? null,
          holdId: hold.id,
          paymentMode: "pay_at_property_demo",
        }),
      });
      const data = (await res.json()) as { reservation?: ReservationRecord; error?: string };
      if (!res.ok || !data.reservation) {
        setPaymentError(data.error ?? "Reservation confirmation failed.");
        toast.error(data.error ?? "Reservation confirmation failed.");
        return;
      }
      setConfirmedReservation(data.reservation);
      setHold(null);
      setStep(6);
      toast.success(`Reservation ${data.reservation.bookingReference} confirmed!`);
    } catch {
      setPaymentError("Network error while confirming reservation.");
    } finally {
      setPaymentBusy(false);
    }
  }

  async function handleInitiateHostedSandbox() {
    if (!hold || paymentBusy) return;
    setPaymentBusy(true);
    setPaymentError("");
    try {
      const idemKey = `elaris-${hold.id}-${paymentMethod}-${hold.pricingQuote.totalMinor}`;
      const res = await fetch("/api/payments/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          holdId: hold.id,
          method: paymentMethod,
          idempotencyKey: idemKey,
          promotionCode: hold.pricingQuote.appliedPromotion?.code ?? null,
          specialRequests: specialRequests.trim() || null,
        }),
      });
      const data = (await res.json()) as {
        transaction?: PaymentTransactionRecord;
        pricingQuote?: StayPriceQuote;
        error?: string;
      };
      if (!res.ok || !data.transaction) {
        setPaymentError(data.error ?? "Could not start hosted sandbox session.");
        return;
      }
      setPaymentSession(data.transaction);
      if (data.pricingQuote) {
        setHold((prev) => (prev ? { ...prev, pricingQuote: data.pricingQuote! } : prev));
      }
    } catch {
      setPaymentError("Could not reach the hosted sandbox gateway.");
    } finally {
      setPaymentBusy(false);
    }
  }

  async function handleCompleteSandboxWebhook(outcome: "capture" | "fail") {
    if (!paymentSession || paymentBusy) return;
    setPaymentBusy(true);
    setPaymentError("");
    const selectedOpt = PAYMENT_OPTIONS.find((o) => o.id === paymentMethod);
    try {
      const res = await fetch("/api/payments/sandbox/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerReference: paymentSession.providerReference,
          checkoutSessionToken: paymentSession.checkoutSessionToken,
          outcome,
          maskedLabel: selectedOpt?.maskedSample ?? "Hosted Sandbox",
          failureReason: outcome === "fail" ? "Simulated sandbox decline — your room hold remains protected for retry." : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        paymentStatus?: string;
        reservation?: ReservationRecord | null;
        error?: string;
      };
      if (!res.ok) {
        setPaymentError(data.error ?? "Sandbox payment verification failed.");
        return;
      }
      if (outcome === "fail") {
        setPaymentSession(null);
        setPaymentError("Sandbox payment declined. Your temporary room hold is still active—retry or choose another payment method.");
        toast.error("Sandbox payment declined — room hold preserved for retry.");
        return;
      }
      if (!data.reservation) {
        setPaymentError("Webhook completed without returning confirmed reservation details.");
        return;
      }
      setConfirmedReservation(data.reservation);
      setHold(null);
      setPaymentSession(null);
      setStep(6);
      toast.success(`Payment verified & reservation ${data.reservation.bookingReference} confirmed!`);
    } catch {
      setPaymentError("Connection lost while verifying sandbox payment webhook.");
    } finally {
      setPaymentBusy(false);
    }
  }

  const returnHref = useMemo(() => {
    const qs = new URLSearchParams({
      mode: discoveryMode,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      adults: String(adults),
      children: String(children),
      ...(roomTypeId ? { roomTypeId } : {}),
      ...(promoCodeInput ? { promo: promoCodeInput } : {}),
    });
    return `/reserve?${qs.toString()}`;
  }, [discoveryMode, checkInDate, checkOutDate, adults, children, roomTypeId, promoCodeInput]);

  const showSidebarSummary = hold !== null && step >= 3 && step <= 5;

  return (
    <div className="space-y-7">
      {/* ====================================================================
          ANIMATED 6-STEP PROGRESS BAR
          ==================================================================== */}
      <nav aria-label="Reservation progress" className="elaris-no-print">
        <ol className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {BOOKING_STEPS.map((s) => {
            const done = step > s.id;
            const current = step === s.id;
            const clickable =
              (s.id === 1 && step !== 6) ||
              (s.id === 2 && step !== 6 && (directRooms !== null || aiResult !== null)) ||
              (s.id >= 3 && s.id <= 5 && hold !== null && step !== 6);

            return (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && setStep(s.id as 1 | 2 | 3 | 4 | 5 | 6)}
                  className={`w-full rounded-md border px-2.5 py-2 text-left transition-all ${
                    current
                      ? "border-[#D4AF37] bg-[#D4AF37]/15 text-[#F8F4E9]"
                      : done
                        ? "border-[#5FB889]/40 bg-[#0E1813] text-[#D8D1C3] hover:border-[#D4AF37]/50"
                        : "border-white/10 bg-[#10100F] text-[#7D7668]"
                  } ${clickable ? "cursor-pointer" : "cursor-default"}`}
                >
                  <div className="flex items-center justify-between gap-1 text-[0.65rem] uppercase tracking-[0.16em]">
                    <span className={current ? "text-[#E8CF91]" : done ? "text-[#5FB889]" : "text-[#7D7668]"}>
                      0{s.id}
                    </span>
                    {done && <Check size={12} className="text-[#5FB889]" />}
                  </div>
                  <p className="text-xs font-medium truncate mt-0.5 sm:hidden">{s.short}</p>
                  <p className="hidden sm:block text-xs font-medium truncate mt-0.5">{s.title}</p>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* REAL AUTHORITATIVE HOLD COUNTDOWN BAR (Shown ONLY when a genuine DB hold is active) */}
      {hold && step >= 3 && step <= 5 && (
        <div
          className="rounded-md border border-[#D4AF37]/40 bg-[#15130E] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
          role="status"
        >
          <span className="inline-flex items-center gap-2 text-[#F8F4E9]">
            <Clock size={15} className="text-[#D4AF37] shrink-0" />
            <span>
              <strong>{hold.roomLabel}</strong> ({hold.roomTypeName}) is exclusively held for your checkout.
            </span>
          </span>
          <span className="inline-flex items-center gap-2 font-mono text-sm font-semibold text-[#E8CF91]">
            Hold expires in {formatCountdown(holdRemainingSec)}
          </span>
        </div>
      )}

      {/* MAIN CONTENT + STICKY SUMMARY LAYOUT */}
      <div className={showSidebarSummary ? "grid gap-7 lg:grid-cols-12 items-start" : ""}>
        <div className={showSidebarSummary ? "lg:col-span-8" : ""}>
          <AnimatePresence mode="wait">
            {/* ==============================================================
                STEP 1 — YOUR ESCAPE (Calendar Search OR Gemini AI Concierge)
                ============================================================== */}
            {step === 1 && (
              <motion.div
                key="step-1"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={ELARIS_SPRINGS.step}
                className="space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div
                    role="tablist"
                    aria-label="Choose booking discovery mode"
                    className="inline-flex rounded-md border border-[#D4AF37]/30 bg-[#111110] p-1 gap-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={discoveryMode === "direct"}
                      onClick={() => setDiscoveryMode("direct")}
                      className={`px-4 py-2 rounded text-xs sm:text-sm font-medium transition-colors inline-flex items-center gap-2 ${
                        discoveryMode === "direct" ? "bg-[#D4AF37] text-[#0D0D0D]" : "text-[#D8D1C3] hover:text-[#F8F4E9]"
                      }`}
                    >
                      <Calendar size={14} />
                      Calendar &amp; Dates
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={discoveryMode === "ai"}
                      onClick={() => setDiscoveryMode("ai")}
                      className={`px-4 py-2 rounded text-xs sm:text-sm font-medium transition-colors inline-flex items-center gap-2 ${
                        discoveryMode === "ai" ? "bg-[#D4AF37] text-[#0D0D0D]" : "text-[#D8D1C3] hover:text-[#F8F4E9]"
                      }`}
                    >
                      <Sparkles size={14} />
                      AI Reservation Concierge
                    </button>
                  </div>

                  {promoCodeInput && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/45 bg-[#D4AF37]/15 px-3 py-1 text-xs text-[#E8CF91]">
                      <Tag size={12} /> Offer {promoCodeInput.toUpperCase()} pre-selected
                    </span>
                  )}
                </div>

                {discoveryMode === "direct" ? (
                  <div className="space-y-6">
                    <SmartAvailabilityCalendar
                      todayIso={todayIso}
                      checkInDate={checkInDate}
                      checkOutDate={checkOutDate}
                      adults={adults}
                      childrenCount={children}
                      roomTypeId={roomTypeId}
                      onSelectRange={(cIn, cOut) => {
                        setCheckInDate(cIn);
                        setCheckOutDate(cOut);
                      }}
                    />

                    {/* Inviting Compact Guest & Preferences Controls */}
                    <div className="elaris-card border-[#D4AF37]/25 p-5 sm:p-6 space-y-5">
                      <div className="grid gap-4 sm:grid-cols-3">
                        {/* Adults Stepper */}
                        <div className="rounded bg-[#0B0B0A] border border-white/10 p-3.5 flex items-center justify-between">
                          <div>
                            <span className="block text-[0.65rem] uppercase tracking-[0.18em] text-[#C9A96E]">Adults</span>
                            <strong className="text-base text-[#F8F4E9]">{adults}</strong>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label="Decrease adults"
                              onClick={() => setAdults((v) => Math.max(1, v - 1))}
                              className="h-9 w-9 rounded border border-white/15 flex items-center justify-center text-[#F8F4E9] hover:border-[#D4AF37]"
                            >
                              <Minus size={14} />
                            </button>
                            <button
                              type="button"
                              aria-label="Increase adults"
                              onClick={() => setAdults((v) => Math.min(8, v + 1))}
                              className="h-9 w-9 rounded border border-white/15 flex items-center justify-center text-[#F8F4E9] hover:border-[#D4AF37]"
                            >
                              <Plus size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Children Stepper */}
                        <div className="rounded bg-[#0B0B0A] border border-white/10 p-3.5 flex items-center justify-between">
                          <div>
                            <span className="block text-[0.65rem] uppercase tracking-[0.18em] text-[#C9A96E]">Children</span>
                            <strong className="text-base text-[#F8F4E9]">{children}</strong>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label="Decrease children"
                              onClick={() => setChildren((v) => Math.max(0, v - 1))}
                              className="h-9 w-9 rounded border border-white/15 flex items-center justify-center text-[#F8F4E9] hover:border-[#D4AF37]"
                            >
                              <Minus size={14} />
                            </button>
                            <button
                              type="button"
                              aria-label="Increase children"
                              onClick={() => setChildren((v) => Math.min(6, v + 1))}
                              className="h-9 w-9 rounded border border-white/15 flex items-center justify-center text-[#F8F4E9] hover:border-[#D4AF37]"
                            >
                              <Plus size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Suite Category Filter */}
                        <div>
                          <label htmlFor="step1-type" className="block text-[0.68rem] uppercase tracking-[0.18em] text-[#C9A96E] mb-1.5">
                            Suite Preference
                          </label>
                          <select
                            id="step1-type"
                            value={roomTypeId}
                            onChange={(e) => setRoomTypeId(e.target.value)}
                            className="elaris-select text-sm"
                          >
                            <option value="">All Categories</option>
                            {roomTypes.map((rt) => (
                              <option key={rt.id} value={rt.id}>{rt.name}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
                        <div className="flex flex-wrap gap-4 text-xs text-[#D8D1C3]">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" checked={quietPreferred} onChange={(e) => setQuietPreferred(e.target.checked)} className="accent-[#D4AF37]" />
                            Quiet Wing
                          </label>
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" checked={highFloorPreferred} onChange={(e) => setHighFloorPreferred(e.target.checked)} className="accent-[#D4AF37]" />
                            High Floor
                          </label>
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" checked={accessibleRequired} onChange={(e) => setAccessibleRequired(e.target.checked)} className="accent-[#D4AF37]" />
                            Step-Free Accessible
                          </label>
                        </div>

                        <button
                          type="button"
                          disabled={directLoading}
                          onClick={() => void runDirectSearch({ moveToStep2: true })}
                          className="elaris-btn-gold text-sm"
                        >
                          {directLoading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
                          <span>{directLoading ? "Checking Live Inventory…" : "Discover Available Suites"}</span>
                          {!directLoading && <ArrowRight size={15} />}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* AI Concierge Natural-Language Input */
                  <form onSubmit={runAiSearch} className="elaris-card border-[#D4AF37]/30 p-5 sm:p-8 space-y-5">
                    <div className="space-y-1.5">
                      <label htmlFor="ai-res-prompt" className="block elaris-serif text-2xl sm:text-3xl text-[#F8F4E9]">
                        Describe Your Ideal Stay
                      </label>
                      <p className="text-xs sm:text-sm text-[#A89F8E]">
                        Write naturally in English, Urdu, or Roman Urdu—mention quiet wings, flexible travel dates, or eligible offers.
                        Availability and pricing are always verified deterministically in PostgreSQL.
                      </p>
                    </div>

                    <textarea
                      id="ai-res-prompt"
                      rows={3}
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="e.g. I want a quiet high-floor king room for 2 adults from 2026-12-20 to 2026-12-23 and use any welcome offer."
                      className="elaris-textarea text-sm sm:text-base"
                    />

                    <div className="space-y-2">
                      <p className="text-[0.68rem] uppercase tracking-[0.18em] text-[#C9A96E]">Suggested Requests</p>
                      <div className="flex flex-wrap gap-2">
                        {EXAMPLE_PROMPTS.map((ex) => (
                          <button
                            key={ex}
                            type="button"
                            onClick={() => setPrompt(ex)}
                            className="text-left text-xs rounded border border-white/15 bg-[#0D0D0D] px-3 py-1.5 text-[#D8D1C3] hover:border-[#D4AF37]/60 hover:text-[#E8CF91] transition-colors"
                          >
                            {ex.length > 72 ? `${ex.slice(0, 72)}…` : ex}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/10 space-y-3">
                      <label className="inline-flex items-center gap-2 text-xs text-[#D8D1C3] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useFormDatesWithAi}
                          onChange={(e) => setUseFormDatesWithAi(e.target.checked)}
                          className="accent-[#D4AF37] h-4 w-4"
                        />
                        Attach explicit dates ({checkInDate} → {checkOutDate}, {adults}A / {children}C)
                      </label>

                      {useFormDatesWithAi && (
                        <div className="grid gap-3 sm:grid-cols-4 pt-1">
                          <div>
                            <label htmlFor="ai-in" className="block text-[0.65rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1">Check-in</label>
                            <input id="ai-in" type="date" value={checkInDate} min={todayIso} onChange={(e) => setCheckInDate(e.target.value)} className="elaris-input text-xs" />
                          </div>
                          <div>
                            <label htmlFor="ai-out" className="block text-[0.65rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1">Checkout</label>
                            <input id="ai-out" type="date" value={checkOutDate} min={checkInDate} onChange={(e) => setCheckOutDate(e.target.value)} className="elaris-input text-xs" />
                          </div>
                          <div>
                            <label htmlFor="ai-a" className="block text-[0.65rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1">Adults</label>
                            <input id="ai-a" type="number" min={1} max={8} value={adults} onChange={(e) => setAdults(Number(e.target.value))} className="elaris-input text-xs" />
                          </div>
                          <div>
                            <label htmlFor="ai-c" className="block text-[0.65rem] uppercase tracking-[0.16em] text-[#C9A96E] mb-1">Children</label>
                            <input id="ai-c" type="number" min={0} max={6} value={children} onChange={(e) => setChildren(Number(e.target.value))} className="elaris-input text-xs" />
                          </div>
                        </div>
                      )}
                    </div>

                    {aiError && (
                      <p className="rounded border border-[#E26D5C]/50 bg-[#E26D5C]/10 px-4 py-3 text-xs text-[#F2B5AC] flex items-center gap-2" role="alert">
                        <AlertCircle size={15} className="shrink-0" /> {aiError}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button type="submit" disabled={aiLoading} className="elaris-btn-gold text-sm">
                        {aiLoading ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                        <span>{aiLoading ? "Consulting Live Inventory & Rates…" : "Discover My Suite"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscoveryMode("direct")}
                        className="text-xs text-[#A89F8E] hover:text-[#E8CF91] underline underline-offset-4"
                      >
                        Or pick dates directly on the calendar
                      </button>
                    </div>

                    {/* Clarification prompt when dates were omitted in natural language */}
                    {aiResult && aiResult.status === "clarification_needed" && aiResult.clarifyingQuestion && (
                      <div className="rounded-md border border-[#D4AF37]/45 bg-[#0D0D0C] p-5 space-y-4">
                        <p className="text-xs uppercase tracking-[0.18em] text-[#C9A96E]">Concierge Clarification</p>
                        <p className="elaris-serif text-2xl text-[#F8F4E9]">{aiResult.clarifyingQuestion}</p>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <input type="date" aria-label="Clarify check-in date" value={checkInDate} min={todayIso} onChange={(e) => setCheckInDate(e.target.value)} className="elaris-input text-xs" />
                          <input type="date" aria-label="Clarify checkout date" value={checkOutDate} min={checkInDate} onChange={(e) => setCheckOutDate(e.target.value)} className="elaris-input text-xs" />
                          <button
                            type="button"
                            disabled={aiLoading}
                            onClick={() => {
                              setUseFormDatesWithAi(true);
                              void runAiSearch(undefined, { checkInDate, checkOutDate });
                            }}
                            className="elaris-btn-gold text-xs"
                          >
                            Verify Dates &amp; Rates
                          </button>
                        </div>
                      </div>
                    )}

                    {aiResult && aiResult.status === "no_availability" && (
                      <div className="rounded-md border border-[#D4AF37]/35 bg-[#0D0D0C] p-5 space-y-3">
                        <h3 className="elaris-serif text-2xl text-[#F8F4E9]">No Single Suite Available for Those Exact Dates</h3>
                        <p className="text-xs text-[#D8D1C3]">{aiResult.clarifyingQuestion ?? aiResult.summaryNote}</p>
                        {aiResult.alternatives.length > 0 && (
                          <div className="grid gap-2.5 sm:grid-cols-3 pt-1">
                            {aiResult.alternatives.map((alt, idx) => (
                              <button
                                key={`${alt.checkInDate}-${idx}`}
                                type="button"
                                onClick={() => {
                                  setCheckInDate(alt.checkInDate);
                                  setCheckOutDate(alt.checkOutDate);
                                  setUseFormDatesWithAi(true);
                                  void runAiSearch(undefined, { checkInDate: alt.checkInDate, checkOutDate: alt.checkOutDate });
                                }}
                                className="rounded border border-[#D4AF37]/35 bg-[#121210] p-3 text-left hover:border-[#D4AF37]"
                              >
                                <span className="text-[0.65rem] uppercase tracking-[0.16em] text-[#C9A96E] block">Verified Alternative</span>
                                <span className="text-xs font-medium text-[#F8F4E9]">{alt.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </form>
                )}
              </motion.div>
            )}

            {/* ==============================================================
                STEP 2 — YOUR SUITE (Verified Recommendations & Live Rates)
                ============================================================== */}
            {step === 2 && (
              <motion.div
                key="step-2"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={ELARIS_SPRINGS.step}
                className="space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="elaris-eyebrow">Step 02 · Verified Live Inventory</p>
                    <h2 className="elaris-serif text-3xl sm:text-4xl text-[#F8F4E9] mt-1">
                      Select Your Suite ({checkInDate} → {checkOutDate})
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="elaris-btn-outline text-xs min-h-[38px] px-3.5 py-1.5"
                    >
                      <ArrowLeft size={14} /> Change Dates / AI Prompt
                    </button>
                  </div>
                </div>

                {/* AI Provenance Banner if viewing AI results */}
                {discoveryMode === "ai" && aiResult && (
                  <div
                    className={`rounded-md border p-4 text-xs flex flex-wrap items-center justify-between gap-3 ${
                      aiResult.mode === "ai"
                        ? "border-[#D4AF37]/30 bg-[#141310] text-[#D8D1C3]"
                        : "border-amber-500/40 bg-amber-950/30 text-amber-200"
                    }`}
                  >
                    <div>
                      <strong className="text-[#E8CF91]">
                        {aiResult.mode === "ai" ? "Gemini AI Concierge Verified" : "Non-AI Deterministic Fallback"}
                      </strong>{" "}
                      · {aiResult.modelName} · Prompt {aiResult.promptVersion} · {aiResult.retrievalMode} · {aiResult.latencyMs} ms
                      <p className="text-[#A89F8E] mt-0.5">{aiResult.fallbackReason ?? aiResult.summaryNote}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscoveryMode("direct");
                        void runDirectSearch({ moveToStep2: false });
                      }}
                      className="text-[#E8CF91] underline underline-offset-4"
                    >
                      Show All Rooms
                    </button>
                  </div>
                )}

                {directError && (
                  <p className="rounded border border-[#E26D5C]/50 bg-[#E26D5C]/10 p-4 text-xs text-[#F2B5AC]" role="alert">
                    {directError}
                  </p>
                )}

                {/* Flexible Date Alternatives if AI found nearby openings */}
                {discoveryMode === "ai" && aiResult && aiResult.alternatives.length > 0 && (
                  <div className="rounded-md border border-[#D4AF37]/25 bg-[#121210] p-4 space-y-2.5">
                    <p className="text-xs uppercase tracking-[0.16em] text-[#C9A96E]">Flexible Nearby Available Dates</p>
                    <div className="flex flex-wrap gap-2">
                      {aiResult.alternatives.map((alt, i) => (
                        <button
                          key={`${alt.checkInDate}-${i}`}
                          type="button"
                          onClick={() => {
                            setCheckInDate(alt.checkInDate);
                            setCheckOutDate(alt.checkOutDate);
                            void runAiSearch(undefined, { checkInDate: alt.checkInDate, checkOutDate: alt.checkOutDate });
                          }}
                          className="rounded border border-[#D4AF37]/35 bg-[#0A0A09] px-3 py-1.5 text-xs text-[#F8F4E9] hover:border-[#D4AF37]"
                        >
                          {alt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* AI Ranked Recommendations Grid */}
                {discoveryMode === "ai" && aiResult && aiResult.recommendations.length > 0 ? (
                  <div className="grid gap-6 md:grid-cols-2">
                    {aiResult.recommendations.map((rec: AiRoomRecommendation, idx: number) => (
                      <motion.article
                        key={rec.roomId}
                        whileHover={{ y: -3 }}
                        transition={ELARIS_SPRINGS.card}
                        className="elaris-card elaris-card-hover overflow-hidden flex flex-col"
                      >
                        <div className="relative aspect-[16/9]">
                          <Image src={rec.heroImage} alt={rec.roomTypeName} fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover" />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0D] via-transparent to-transparent" />
                          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                            <span className="rounded bg-[#D4AF37] px-2.5 py-0.5 text-xs font-semibold text-[#0D0D0D]">
                              #{idx + 1} · {rec.fitScore}% Fit
                            </span>
                            <span className="rounded bg-[#0D0D0D]/85 border border-[#5FB889]/50 px-2.5 py-0.5 text-xs text-[#5FB889]">
                              Available
                            </span>
                          </div>
                          {rec.pricing && (
                            <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between">
                              <div>
                                <span className="block text-[0.6rem] uppercase tracking-[0.18em] text-[#C9A96E]">
                                  Demo Stay Total ({rec.pricing.nights}n · incl. tax)
                                </span>
                                <strong className="elaris-serif text-2xl text-[#F8F4E9]">
                                  {formatMoney(rec.pricing.totalMinor, rec.pricing.currency)}
                                </strong>
                              </div>
                              {rec.pricing.bestEligibleOffer && (
                                <span className="rounded bg-[#5FB889]/20 border border-[#5FB889]/50 px-2 py-0.5 text-[0.65rem] text-[#8CE0B4]">
                                  {rec.pricing.bestEligibleOffer.code} Eligible
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="p-5 flex flex-col flex-1 space-y-3.5">
                          <div>
                            <p className="text-[0.68rem] uppercase tracking-[0.18em] text-[#C9A96E]">
                              {rec.roomLabel} · Floor {rec.floor} · {rec.wing}
                            </p>
                            <h3 className="elaris-serif text-2xl text-[#F8F4E9] mt-0.5">{rec.headline}</h3>
                            <p className="text-xs sm:text-sm text-[#D8D1C3] mt-1.5 leading-relaxed">{rec.explanation}</p>
                          </div>

                          <div className="flex flex-wrap gap-3 text-xs text-[#A89F8E]">
                            <span className="inline-flex items-center gap-1"><BedDouble size={13} className="text-[#D4AF37]" /> {rec.bedConfiguration}</span>
                            <span className="inline-flex items-center gap-1"><Users size={13} className="text-[#D4AF37]" /> Max {rec.maxOccupancy}</span>
                            {rec.isQuietZone && <span className="inline-flex items-center gap-1 text-[#E8CF91]"><VolumeX size={13} /> Quiet</span>}
                            {rec.isAccessible && <span className="inline-flex items-center gap-1 text-[#E8CF91]"><Accessibility size={13} /> Accessible</span>}
                          </div>

                          {rec.matchedPreferences.length > 0 && (
                            <ul className="space-y-1 text-xs text-[#D8D1C3]">
                              {rec.matchedPreferences.slice(0, 3).map((m) => (
                                <li key={m} className="flex items-start gap-1.5">
                                  <Check size={13} className="text-[#5FB889] mt-0.5 shrink-0" />
                                  <span>{m}</span>
                                </li>
                              ))}
                            </ul>
                          )}

                          <div className="mt-auto pt-4 border-t border-white/10 flex items-center justify-between gap-2">
                            <Link href={`/rooms/${rec.roomTypeSlug}`} className="text-xs text-[#C9A96E] hover:text-[#E8CF91]">
                              Suite Details
                            </Link>
                            <button
                              type="button"
                              disabled={holdBusy}
                              onClick={() =>
                                void selectSuiteAndCreateHold({
                                  roomId: rec.roomId,
                                  roomLabel: rec.roomLabel,
                                  roomTypeName: rec.roomTypeName,
                                  checkIn: aiResult.extracted.checkInDate ?? checkInDate,
                                  checkOut: aiResult.extracted.checkOutDate ?? checkOutDate,
                                  adultsCount: aiResult.extracted.adults ?? adults,
                                  childrenCount: aiResult.extracted.children ?? children,
                                  aiRunId: aiResult.runId,
                                  suggestedPromo: rec.pricing?.bestEligibleOffer?.code ?? null,
                                })
                              }
                              className="elaris-btn-gold text-xs py-2 px-4 min-h-[40px]"
                            >
                              {holdBusy ? <Loader2 size={14} className="animate-spin" /> : null}
                              <span>Select &amp; Hold Suite</span>
                              <ArrowRight size={14} />
                            </button>
                          </div>
                        </div>
                      </motion.article>
                    ))}
                  </div>
                ) : directLoading ? (
                  <div className="elaris-card p-10 text-center text-sm text-[#D8D1C3] flex items-center justify-center gap-2.5">
                    <Loader2 size={18} className="animate-spin text-[#D4AF37]" />
                    Verifying real-time suite availability and demonstration rates…
                  </div>
                ) : directRooms && directRooms.length > 0 ? (
                  <div className="grid gap-6 md:grid-cols-2">
                    {directRooms.map((room) => (
                      <motion.article
                        key={room.roomId}
                        whileHover={{ y: -3 }}
                        transition={ELARIS_SPRINGS.card}
                        className="elaris-card elaris-card-hover overflow-hidden flex flex-col"
                      >
                        <div className="relative aspect-[16/9]">
                          <Image src={room.heroImage} alt={room.roomTypeName} fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover" />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0D] via-transparent to-transparent" />
                          <span className="absolute top-3 left-3 rounded bg-[#0D0D0D]/85 border border-[#5FB889]/50 px-2.5 py-0.5 text-xs text-[#5FB889]">
                            Available · {room.roomLabel}
                          </span>
                          {room.priceQuote && (
                            <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between">
                              <div>
                                <span className="block text-[0.6rem] uppercase tracking-[0.18em] text-[#C9A96E]">
                                  Demo Total ({room.priceQuote.nights}n · incl. tax &amp; service)
                                </span>
                                <strong className="elaris-serif text-2xl text-[#F8F4E9]">
                                  {formatMoney(room.priceQuote.totalMinor, room.priceQuote.currency)}
                                </strong>
                              </div>
                              {room.priceQuote.weekendNights > 0 && (
                                <span className="rounded bg-[#D4AF37]/20 border border-[#D4AF37]/40 px-2 py-0.5 text-[0.65rem] text-[#E8CF91]">
                                  Includes Weekend Rate
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="p-5 flex flex-col flex-1 space-y-3">
                          <div>
                            <p className="text-[0.68rem] uppercase tracking-[0.18em] text-[#C9A96E]">
                              Floor {room.floor} · {room.wing} · {room.viewType}
                            </p>
                            <h3 className="elaris-serif text-2xl text-[#F8F4E9]">{room.roomTypeName}</h3>
                            <p className="text-xs text-[#A89F8E] mt-1 line-clamp-2">{room.description}</p>
                          </div>

                          <div className="flex flex-wrap gap-3 text-xs text-[#D8D1C3]">
                            <span className="inline-flex items-center gap-1"><BedDouble size={13} className="text-[#D4AF37]" /> {room.bedConfiguration}</span>
                            <span className="inline-flex items-center gap-1"><Users size={13} className="text-[#D4AF37]" /> Up to {room.maxOccupancy}</span>
                            {room.isQuietZone && <span className="inline-flex items-center gap-1 text-[#E8CF91]"><VolumeX size={13} /> Quiet Zone</span>}
                            {room.isAccessible && <span className="inline-flex items-center gap-1 text-[#E8CF91]"><Accessibility size={13} /> Step-Free</span>}
                          </div>

                          <div className="mt-auto pt-4 border-t border-white/10 flex items-center justify-between gap-2">
                            <Link href={`/rooms/${room.roomTypeSlug}`} className="text-xs text-[#C9A96E] hover:text-[#E8CF91]">
                              Gallery &amp; Details
                            </Link>
                            <button
                              type="button"
                              disabled={holdBusy}
                              onClick={() =>
                                void selectSuiteAndCreateHold({
                                  roomId: room.roomId,
                                  roomLabel: room.roomLabel,
                                  roomTypeName: room.roomTypeName,
                                  checkIn: checkInDate,
                                  checkOut: checkOutDate,
                                  adultsCount: adults,
                                  childrenCount: children,
                                  aiRunId: null,
                                })
                              }
                              className="elaris-btn-gold text-xs py-2 px-4 min-h-[40px]"
                            >
                              {holdBusy ? <Loader2 size={14} className="animate-spin" /> : null}
                              <span>Select &amp; Hold Suite</span>
                              <ArrowRight size={14} />
                            </button>
                          </div>
                        </div>
                      </motion.article>
                    ))}
                  </div>
                ) : (
                  <div className="elaris-card p-8 space-y-4">
                    <h3 className="elaris-serif text-2xl text-[#F8F4E9]">No Suites Available for Selected Filters</h3>
                    <p className="text-sm text-[#A89F8E]">
                      All matching suites are reserved or under operational hold for those dates.
                    </p>
                    {directAlternatives.length > 0 && (
                      <div className="grid gap-3 sm:grid-cols-3">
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
                            className="rounded border border-[#D4AF37]/35 bg-[#0D0D0D] p-3.5 text-left hover:border-[#D4AF37]"
                          >
                            <span className="text-[0.65rem] uppercase tracking-[0.16em] text-[#C9A96E] block">Verified Opening</span>
                            <span className="text-xs font-medium text-[#F8F4E9]">{alt.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}

            {/* ==============================================================
                STEP 3 — YOUR DETAILS (Prefilled Guest Profile, Minimal Fields)
                ============================================================== */}
            {step === 3 && hold && guest && (
              <motion.div
                key="step-3"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={ELARIS_SPRINGS.step}
                className="elaris-card border-[#D4AF37]/30 p-6 sm:p-8 space-y-6"
              >
                <div>
                  <p className="elaris-eyebrow">Step 03 · Verified Guest Profile</p>
                  <h2 className="elaris-serif text-3xl text-[#F8F4E9] mt-1">Confirm Your Stay Details</h2>
                  <p className="text-xs sm:text-sm text-[#A89F8E] mt-1">
                    Automatically prefilled from your private Élaris account—no repetitive paperwork required.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 text-sm">
                  <div className="rounded bg-[#0B0B0A] border border-white/10 p-4">
                    <span className="block text-[0.65rem] uppercase tracking-[0.18em] text-[#C9A96E]">Primary Guest</span>
                    <strong className="text-[#F8F4E9] block mt-1">{guest.name}</strong>
                  </div>
                  <div className="rounded bg-[#0B0B0A] border border-white/10 p-4">
                    <span className="block text-[0.65rem] uppercase tracking-[0.18em] text-[#C9A96E]">Confirmation Email</span>
                    <strong className="text-[#F8F4E9] block mt-1 truncate">{guest.email}</strong>
                  </div>
                </div>

                <div>
                  <label htmlFor="step3-requests" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-2">
                    Arrival Notes or Comfort Preferences (Optional)
                  </label>
                  <textarea
                    id="step3-requests"
                    rows={3}
                    maxLength={1000}
                    value={specialRequests}
                    onChange={(e) => setSpecialRequests(e.target.value)}
                    placeholder="e.g. Late arrival around 21:00, hypoallergenic feather-free pillows, quiet-wing preference."
                    className="elaris-textarea text-sm"
                  />
                  <p className="text-[0.7rem] text-[#A89F8E] mt-1.5 inline-flex items-center gap-1.5">
                    <ShieldCheck size={13} className="text-[#D4AF37]" />
                    For your privacy, never enter payment card numbers, PINs, or passport numbers here.
                  </p>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <button type="button" onClick={() => setStep(2)} className="elaris-btn-outline text-xs">
                    <ArrowLeft size={14} /> Choose Another Suite
                  </button>
                  <button type="button" onClick={() => setStep(4)} className="elaris-btn-gold text-sm">
                    Continue to Benefits &amp; Offers <ArrowRight size={15} />
                  </button>
                </div>
              </motion.div>
            )}

            {/* ==============================================================
                STEP 4 — YOUR BENEFITS (Server-Validated Promotions Engine)
                ============================================================== */}
            {step === 4 && hold && (
              <motion.div
                key="step-4"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={ELARIS_SPRINGS.step}
                className="elaris-card border-[#D4AF37]/30 p-6 sm:p-8 space-y-6"
              >
                <div>
                  <p className="elaris-eyebrow">Step 04 · Exclusive Privileges</p>
                  <h2 className="elaris-serif text-3xl text-[#F8F4E9] mt-1">Select an Eligible Benefit</h2>
                  <p className="text-xs sm:text-sm text-[#A89F8E] mt-1">
                    One non-stackable demonstration privilege may be applied per reservation, validated strictly server-side.
                  </p>
                </div>

                {/* Manual Offer Code Entry */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void applyOfferToHold(promoCodeInput.trim() || null);
                  }}
                  className="flex flex-wrap gap-2.5"
                >
                  <input
                    type="text"
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                    placeholder="Enter privilege code (e.g. WELCOME10, EARLY15)"
                    aria-label="Enter promotional offer code"
                    className="elaris-input flex-1 min-w-[200px] font-mono text-sm uppercase"
                  />
                  <button type="submit" disabled={applyingPromo} className="elaris-btn-outline text-xs">
                    {applyingPromo ? <Loader2 size={14} className="animate-spin" /> : <Tag size={14} />}
                    Apply Code
                  </button>
                  {hold.pricingQuote.appliedPromotion && (
                    <button
                      type="button"
                      disabled={applyingPromo}
                      onClick={() => void applyOfferToHold(null)}
                      className="rounded border border-white/15 px-3 text-xs text-[#A89F8E] hover:text-[#F8F4E9]"
                    >
                      Remove
                    </button>
                  )}
                </form>

                {hold.pricingQuote.promotionError && (
                  <p className="rounded border border-amber-500/40 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
                    {hold.pricingQuote.promotionError}
                  </p>
                )}

                {/* Live Server-Evaluated Offers */}
                {loadingPromos ? (
                  <div className="py-6 text-center text-xs text-[#A89F8E] flex items-center justify-center gap-2">
                    <Loader2 size={14} className="animate-spin text-[#D4AF37]" /> Evaluating your eligible offers…
                  </div>
                ) : (
                  <div className="space-y-3">
                    {evaluatedPromos.map(({ promotion, eligible, discountMinor, reason }) => {
                      const isApplied = hold.pricingQuote.appliedPromotion?.id === promotion.id;
                      return (
                        <div
                          key={promotion.id}
                          className={`rounded-md border p-4 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                            isApplied
                              ? "border-[#5FB889] bg-[#0E1813]"
                              : eligible
                                ? "border-[#D4AF37]/35 bg-[#121210]"
                                : "border-white/10 bg-[#0B0B0A]/60 opacity-75"
                          }`}
                        >
                          <div className="space-y-1 max-w-md">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-[#E8CF91] font-semibold">{promotion.code}</span>
                              <span className="text-sm font-medium text-[#F8F4E9]">{promotion.name}</span>
                              {isApplied && (
                                <span className="rounded bg-[#5FB889]/20 px-2 py-0.5 text-[0.65rem] uppercase tracking-wider text-[#5FB889]">
                                  Applied
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#A89F8E]">{eligible ? promotion.tagline : reason}</p>
                          </div>

                          <div className="flex items-center gap-3">
                            {eligible && discountMinor > 0 && (
                              <span className="text-xs font-semibold text-[#5FB889]">
                                Save {formatMoney(discountMinor, hold.pricingQuote.currency)}
                              </span>
                            )}
                            {eligible ? (
                              <button
                                type="button"
                                disabled={applyingPromo || isApplied}
                                onClick={() => void applyOfferToHold(promotion.code)}
                                className={isApplied ? "elaris-btn-outline text-xs min-h-[36px] px-3 py-1" : "elaris-btn-gold text-xs min-h-[36px] px-3.5 py-1"}
                              >
                                {isApplied ? "Selected" : "Apply"}
                              </button>
                            ) : (
                              <span className="text-[0.68rem] uppercase tracking-wider text-[#8C734A]">Not Eligible</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <button type="button" onClick={() => setStep(3)} className="elaris-btn-outline text-xs">
                    <ArrowLeft size={14} /> Back to Details
                  </button>
                  <button type="button" onClick={() => setStep(5)} className="elaris-btn-gold text-sm">
                    Continue to Secure Payment <ArrowRight size={15} />
                  </button>
                </div>
              </motion.div>
            )}

            {/* ==============================================================
                STEP 5 — SECURE PAYMENT (Hosted Sandbox Architecture + HMAC Webhook)
                ============================================================== */}
            {step === 5 && hold && (
              <motion.div
                key="step-5"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={ELARIS_SPRINGS.step}
                className="elaris-card border-[#D4AF37]/30 p-6 sm:p-8 space-y-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="elaris-eyebrow">Step 05 · Secure Payment</p>
                    <h2 className="elaris-serif text-3xl text-[#F8F4E9] mt-1">Choose Settlement Method</h2>
                    <p className="text-xs sm:text-sm text-[#A89F8E] mt-1">
                      Hosted checkout architecture designed for SBP-regulated Pakistani rails (Safepay / PayFast / Raast) &amp; international cards.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/12 px-3 py-1 text-[0.68rem] uppercase tracking-[0.16em] text-[#E8CF91]">
                    <Lock size={12} /> Sandbox Test Mode
                  </span>
                </div>

                <div className="rounded border border-[#5FB889]/30 bg-[#0D1611] p-3.5 text-xs text-[#D8D1C3] flex items-start gap-2.5">
                  <ShieldCheck size={16} className="text-[#5FB889] shrink-0 mt-0.5" />
                  <span>
                    <strong>Payment Privacy Guarantee:</strong> Zero real money is charged in Test Mode. Élaris never collects,
                    logs, or stores raw card numbers, CVV, PINs, or OTPs—and never sends payment details to Gemini AI.
                  </span>
                </div>

                {/* Method Selection Radio Cards */}
                <div className="grid gap-3">
                  {PAYMENT_OPTIONS.map((opt) => {
                    const active = paymentMethod === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void handleSelectPaymentMethod(opt.id)}
                        className={`text-left rounded-md border p-4 transition-all flex items-start justify-between gap-3 ${
                          active
                            ? "border-[#D4AF37] bg-[#D4AF37]/12"
                            : "border-white/12 bg-[#0D0D0C] hover:border-[#D4AF37]/40"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={`mt-1 h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                              active ? "border-[#D4AF37] bg-[#D4AF37]" : "border-white/30"
                            }`}
                          >
                            {active && <span className="h-1.5 w-1.5 rounded-full bg-[#0D0D0D]" />}
                          </span>
                          <div>
                            <p className="text-sm font-medium text-[#F8F4E9]">{opt.title}</p>
                            <p className="text-xs text-[#A89F8E] mt-0.5">{opt.subtitle}</p>
                          </div>
                        </div>
                        <span className="rounded border border-[#D4AF37]/35 px-2 py-0.5 text-[0.65rem] text-[#E8CF91] shrink-0">
                          {opt.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Hosted Sandbox Checkout Panel (when online sandbox rail is initiated) */}
                {paymentSession && paymentMethod !== "pay_at_property_demo" && (
                  <div className="rounded-md border border-[#D4AF37]/50 bg-[#0B0B0A] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#E8CF91]">
                        {paymentMethod === "safepay_sandbox_wallet" ? <Smartphone size={14} /> : <CreditCard size={14} />}
                        Hosted Sandbox Checkout Session Ready
                      </span>
                      <span className="font-mono text-xs text-[#C9A96E]">{paymentSession.providerReference}</span>
                    </div>
                    <p className="text-xs text-[#D8D1C3] leading-relaxed">
                      Server-locked amount: <strong className="text-[#F8F4E9]">{formatMoney(paymentSession.amountMinor, paymentSession.currency)}</strong>.
                      Complete the hosted sandbox authorization below to dispatch an HMAC-SHA256 signed webhook and confirm your booking.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={paymentBusy}
                        onClick={() => void handleCompleteSandboxWebhook("capture")}
                        className="elaris-btn-gold text-xs flex-1"
                      >
                        {paymentBusy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                        <span>Authorize &amp; Confirm Booking (Sandbox Webhook)</span>
                      </button>
                      <button
                        type="button"
                        disabled={paymentBusy}
                        onClick={() => void handleCompleteSandboxWebhook("fail")}
                        className="rounded border border-[#E26D5C]/45 px-4 py-2.5 text-xs text-[#F2B5AC] hover:bg-[#E26D5C]/15 transition-colors"
                      >
                        Simulate Declined Payment
                      </button>
                    </div>
                  </div>
                )}

                {paymentError && (
                  <p className="rounded border border-[#E26D5C]/50 bg-[#E26D5C]/10 px-4 py-3 text-xs text-[#F2B5AC] flex items-center gap-2" role="alert">
                    <AlertCircle size={15} className="shrink-0" /> {paymentError}
                  </p>
                )}

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <button type="button" onClick={() => setStep(4)} className="elaris-btn-outline text-xs">
                    <ArrowLeft size={14} /> Back to Benefits
                  </button>

                  {paymentMethod === "pay_at_property_demo" ? (
                    <button
                      type="button"
                      disabled={paymentBusy}
                      onClick={() => void handleConfirmPayAtProperty()}
                      className="elaris-btn-gold text-sm"
                    >
                      {paymentBusy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                      <span>{paymentBusy ? "Confirming in PostgreSQL…" : "Complete Your Reservation"}</span>
                    </button>
                  ) : !paymentSession ? (
                    <button
                      type="button"
                      disabled={paymentBusy}
                      onClick={() => void handleInitiateHostedSandbox()}
                      className="elaris-btn-gold text-sm"
                    >
                      {paymentBusy ? <Loader2 size={15} className="animate-spin" /> : <Lock size={15} />}
                      <span>{paymentBusy ? "Opening Hosted Sandbox…" : "Proceed to Hosted Sandbox Checkout"}</span>
                    </button>
                  ) : null}
                </div>
              </motion.div>
            )}

            {/* ==============================================================
                STEP 6 — YOUR STAY AWAITS (Luxury Digital Reservation Card)
                ============================================================== */}
            {step === 6 && confirmedReservation && (
              <motion.div
                key="step-6"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={ELARIS_SPRINGS.layout}
                className="space-y-6"
              >
                <DigitalReservationCard
                  reservation={confirmedReservation}
                  showCelebrationHeader
                />
                <div className="elaris-no-print flex flex-wrap justify-center gap-3 pt-2">
                  <Link href="/guest" className="elaris-btn-gold text-sm">
                    Go to Guest Dashboard <ArrowRight size={15} />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmedReservation(null);
                      setStep(1);
                    }}
                    className="elaris-btn-outline text-sm"
                  >
                    Plan Another Stay
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ==================================================================
            PERSISTENT STICKY RESERVATION PRICE SUMMARY (Steps 3–5)
            ================================================================== */}
        {showSidebarSummary && hold && (
          <aside className="lg:col-span-4 lg:sticky lg:top-24 elaris-card border-[#D4AF37]/30 p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3 pb-3.5 border-b border-white/10">
              <div className="relative h-14 w-20 rounded overflow-hidden shrink-0">
                <Image src={hold.heroImage} alt={hold.roomTypeName} fill sizes="80px" className="object-cover" />
              </div>
              <div className="min-w-0">
                <p className="text-[0.65rem] uppercase tracking-[0.18em] text-[#C9A96E]">{hold.roomLabel}</p>
                <h3 className="elaris-serif text-xl text-[#F8F4E9] truncate">{hold.roomTypeName}</h3>
                <p className="text-xs text-[#A89F8E]">
                  {hold.checkInDate} → {hold.checkOutDate} ({hold.nights}n)
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              {hold.pricingQuote.nightlyBreakdown.map((night) => (
                <div key={night.date} className="flex items-center justify-between text-[#D8D1C3]">
                  <span>
                    {night.date}
                    {night.isWeekend && <span className="ml-1.5 text-[0.65rem] text-[#E8CF91]">(Weekend)</span>}
                  </span>
                  <span>{formatMoney(night.nightlyMinor, hold.pricingQuote.currency)}</span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-white/10 space-y-2 text-xs">
              <div className="flex justify-between text-[#D8D1C3]">
                <span>Room Subtotal</span>
                <span>{formatMoney(hold.pricingQuote.roomSubtotalMinor, hold.pricingQuote.currency)}</span>
              </div>

              {hold.pricingQuote.appliedPromotion && hold.pricingQuote.discountMinor > 0 && (
                <div className="flex justify-between text-[#5FB889] font-medium">
                  <span>Offer ({hold.pricingQuote.appliedPromotion.code})</span>
                  <span>−{formatMoney(hold.pricingQuote.discountMinor, hold.pricingQuote.currency)}</span>
                </div>
              )}

              <div className="flex justify-between text-[#A89F8E]">
                <span>Service Charge ({(hold.pricingQuote.serviceChargeBps / 100).toFixed(0)}%)</span>
                <span>{formatMoney(hold.pricingQuote.serviceChargeMinor, hold.pricingQuote.currency)}</span>
              </div>

              <div className="flex justify-between text-[#A89F8E]">
                <span>Estimated Tax ({(hold.pricingQuote.taxBps / 100).toFixed(0)}%)</span>
                <span>{formatMoney(hold.pricingQuote.taxMinor, hold.pricingQuote.currency)}</span>
              </div>

              <div className="pt-3 border-t border-[#D4AF37]/25 flex items-baseline justify-between">
                <span className="text-xs uppercase tracking-[0.16em] text-[#E8CF91]">Authoritative Demo Total</span>
                <strong className="elaris-serif text-2xl text-[#F8F4E9]">
                  {formatMoney(hold.pricingQuote.totalMinor, hold.pricingQuote.currency)}
                </strong>
              </div>
            </div>

            <p className="text-[0.68rem] text-[#8C734A] leading-relaxed">
              {hold.pricingQuote.pricingDisclaimer}
            </p>
          </aside>
        )}
      </div>

      {/* ====================================================================
          SIGN-IN / JOIN PROMPT MODAL (Only triggered when unauthenticated guest picks a suite!)
          ==================================================================== */}
      <AnimatePresence>
        {authPromptRoom && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setAuthPromptRoom(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={ELARIS_SPRINGS.modal}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md elaris-card border-[#D4AF37]/45 p-6 sm:p-7 space-y-5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[0.68rem] uppercase tracking-[0.2em] text-[#C9A96E]">Continue Your Reservation</p>
                  <h3 className="elaris-serif text-3xl text-[#F8F4E9] mt-0.5">{authPromptRoom.roomTypeName}</h3>
                  <p className="text-xs text-[#A89F8E] mt-1">
                    {authPromptRoom.roomLabel} · {authPromptRoom.checkIn} → {authPromptRoom.checkOut}
                  </p>
                </div>
                <button type="button" onClick={() => setAuthPromptRoom(null)} aria-label="Close" className="text-[#A89F8E] hover:text-[#F8F4E9]">
                  <X size={18} />
                </button>
              </div>

              <p className="text-xs sm:text-sm text-[#D8D1C3] leading-relaxed">
                Sign in or create a free Élaris guest account to place a 15-minute checkout hold, apply <strong className="text-[#E8CF91]">WELCOME10 (10% Off)</strong>, and receive your signed Digital Reservation Pass.
              </p>

              <div className="grid gap-2.5">
                <Link
                  href={`/guest/register?next=${encodeURIComponent(returnHref)}`}
                  className="elaris-btn-gold w-full text-sm"
                >
                  Join Élaris &amp; Unlock 10% Off <ArrowRight size={15} />
                </Link>
                <Link
                  href={`/guest/login?next=${encodeURIComponent(returnHref)}`}
                  className="elaris-btn-outline w-full text-sm"
                >
                  Sign In to Existing Account
                </Link>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
