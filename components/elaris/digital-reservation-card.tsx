"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  CalendarPlus,
  CheckCircle2,
  Download,
  Printer,
  QrCode,
  ShieldCheck,
  Tag,
} from "lucide-react";
import { ElarisMonogram } from "@/components/elaris/brand-mark";
import { ELARIS_SPRINGS } from "@/lib/motion/springs";
import { formatMoney } from "@/lib/pricing/money";
import type { ReservationRecord } from "@/lib/reservations/engine";

interface DigitalReservationCardProps {
  reservation: ReservationRecord;
  showCelebrationHeader?: boolean;
  compact?: boolean;
}

function formatPaymentStatusLabel(res: ReservationRecord): string {
  if (res.maskedPaymentLabel) {
    const statusWord =
      res.paymentStatus === "captured_demo"
        ? "Paid (Sandbox)"
        : res.paymentStatus === "refunded_demo"
          ? "Refunded (Sandbox)"
          : res.paymentStatus === "failed_demo"
            ? "Failed (Sandbox)"
            : "Settle at Property";
    return `${res.maskedPaymentLabel} · ${statusWord}`;
  }
  if (res.paymentStatus === "captured_demo") return "Hosted Sandbox · Paid (Test Mode)";
  if (res.paymentStatus === "authorized_demo") return "Sandbox · Authorized (Test Mode)";
  if (res.paymentStatus === "refunded_demo") return "Sandbox · Refunded";
  return "Pay at Property (Demonstration)";
}

export function DigitalReservationCard({
  reservation,
  showCelebrationHeader = false,
  compact = false,
}: DigitalReservationCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrPayload, setQrPayload] = useState<string | null>(reservation.passSignature ?? null);

  useEffect(() => {
    let active = true;
    fetch(`/api/reservations/${reservation.id}/pass`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { qrDataUrl?: string; qrPayload?: string } | null) => {
        if (!active || !data) return;
        if (data.qrDataUrl) setQrDataUrl(data.qrDataUrl);
        if (data.qrPayload) setQrPayload(data.qrPayload);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [reservation.id]);

  function handleDownloadSummary() {
    const lines = [
      "ÉLARIS HOTELS — DIGITAL RESERVATION PASS",
      "Every Stay, Extraordinary.",
      "--------------------------------------------------",
      `Booking Reference: ${reservation.bookingReference}`,
      `Status:            ${reservation.status.replace("_", " ").toUpperCase()}`,
      `Guest Name:        ${reservation.guestName}`,
      `Suite Category:    ${reservation.roomTypeName}`,
      `Room Assignment:   ${reservation.roomLabel ? `${reservation.roomLabel} (Floor ${reservation.floor}, ${reservation.wing})` : "Room assignment pending"}`,
      `Check-In:          ${reservation.checkInDate} (from 14:00)`,
      `Check-Out:         ${reservation.checkOutDate} (by 11:00)`,
      `Duration:          ${reservation.nights} night(s)`,
      `Guests:            ${reservation.adults} adult(s)${reservation.children > 0 ? `, ${reservation.children} child(ren)` : ""}`,
      ...(reservation.appliedPromotionCode
        ? [`Applied Offer:     ${reservation.appliedPromotionName ?? reservation.appliedPromotionCode} (${reservation.appliedPromotionCode})`]
        : []),
      ...(reservation.totalMinor !== null && reservation.totalMinor !== undefined
        ? [`Demo Total:        ${formatMoney(reservation.totalMinor, reservation.currency ?? "PKR")}`]
        : []),
      `Payment Status:    ${formatPaymentStatusLabel(reservation)}`,
      ...(qrPayload ? [`Pass Verification: ${qrPayload}`] : []),
      "--------------------------------------------------",
      "Demonstration Hospitality Platform — No real charge processed.",
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Elaris-Pass-${reservation.bookingReference}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {showCelebrationHeader && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={ELARIS_SPRINGS.modal}
          className="text-center space-y-2 py-2"
          role="status"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-[#5FB889]/40 bg-[#5FB889]/12 px-4 py-1.5 text-xs uppercase tracking-[0.2em] text-[#5FB889]">
            <CheckCircle2 size={14} />
            Authoritative Database Confirmation
          </div>
          <h2 className="elaris-serif elaris-heading-section text-[#F8F4E9]">
            Your Extraordinary Stay Awaits.
          </h2>
          <p className="text-xs sm:text-sm text-[#D8D1C3] max-w-xl mx-auto">
            Thank you for choosing Élaris Hotels. Your reservation is confirmed and your digital arrival pass is ready below.
          </p>
        </motion.div>
      )}

      {/* Luxury Metallic-Gold & Obsidian Digital Reservation Card */}
      <motion.article
        initial={{ opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={ELARIS_SPRINGS.layout}
        className="elaris-pass-surface relative overflow-hidden rounded-xl p-5 sm:p-8"
        aria-label={`Digital reservation pass ${reservation.bookingReference}`}
      >
        {/* Subtle decorative corner gold hairlines */}
        <div
          className="pointer-events-none absolute top-3 left-3 h-7 w-7 border-t border-l border-[#D4AF37]/45"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute bottom-3 right-3 h-7 w-7 border-b border-r border-[#D4AF37]/45"
          aria-hidden="true"
        />

        {/* Pass Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#D4AF37]/25">
          <div className="flex items-center gap-3">
            <ElarisMonogram className="h-9 w-9 sm:h-10 sm:w-10" />
            <div>
              <p className="elaris-serif text-lg sm:text-xl tracking-[0.2em] uppercase text-[#F8F4E9] leading-none">
                Élaris Hotels
              </p>
              <p className="text-[0.65rem] uppercase tracking-[0.24em] text-[#C9A96E] mt-1">
                Digital Reservation Pass
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/45 bg-[#D4AF37]/15 px-3 py-1 text-[0.68rem] uppercase tracking-[0.16em] text-[#E8CF91]">
              {reservation.status.replace("_", " ")}
            </span>
            <p className="font-mono text-sm sm:text-base font-semibold tracking-wider text-[#F8F4E9] mt-1.5">
              {reservation.bookingReference}
            </p>
          </div>
        </div>

        {/* Pass Core Grid */}
        <div className={`grid gap-6 ${compact ? "md:grid-cols-12" : "lg:grid-cols-12"} py-6 items-center`}>
          <div className={`${compact ? "md:col-span-8" : "lg:col-span-8"} space-y-5`}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <span className="block text-[0.64rem] uppercase tracking-[0.2em] text-[#C9A96E]">Primary Guest</span>
                <p className="elaris-serif text-2xl text-[#F8F4E9] mt-0.5">{reservation.guestName}</p>
              </div>
              <div>
                <span className="block text-[0.64rem] uppercase tracking-[0.2em] text-[#C9A96E]">Accommodation</span>
                <p className="elaris-serif text-2xl text-[#F8F4E9] mt-0.5">{reservation.roomTypeName}</p>
                <p className="text-xs text-[#D8D1C3]">
                  {reservation.roomLabel
                    ? `${reservation.roomLabel} · Floor ${reservation.floor} · ${reservation.wing}`
                    : "Room assignment pending"}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded bg-[#0A0A09]/80 border border-white/10 p-3">
                <span className="block text-[0.62rem] uppercase tracking-[0.16em] text-[#A89F8E]">Check-In</span>
                <strong className="block text-sm text-[#F8F4E9] mt-0.5">{reservation.checkInDate}</strong>
                <span className="text-[0.68rem] text-[#C9A96E]">From 14:00</span>
              </div>
              <div className="rounded bg-[#0A0A09]/80 border border-white/10 p-3">
                <span className="block text-[0.62rem] uppercase tracking-[0.16em] text-[#A89F8E]">Check-Out</span>
                <strong className="block text-sm text-[#F8F4E9] mt-0.5">{reservation.checkOutDate}</strong>
                <span className="text-[0.68rem] text-[#C9A96E]">By 11:00</span>
              </div>
              <div className="rounded bg-[#0A0A09]/80 border border-white/10 p-3">
                <span className="block text-[0.62rem] uppercase tracking-[0.16em] text-[#A89F8E]">Duration</span>
                <strong className="block text-sm text-[#F8F4E9] mt-0.5">
                  {reservation.nights} {reservation.nights === 1 ? "Night" : "Nights"}
                </strong>
                <span className="text-[0.68rem] text-[#A89F8E]">{reservation.bedConfiguration}</span>
              </div>
              <div className="rounded bg-[#0A0A09]/80 border border-white/10 p-3">
                <span className="block text-[0.62rem] uppercase tracking-[0.16em] text-[#A89F8E]">Guests</span>
                <strong className="block text-sm text-[#F8F4E9] mt-0.5">
                  {reservation.adults}A{reservation.children > 0 ? ` · ${reservation.children}C` : ""}
                </strong>
                <span className="text-[0.68rem] text-[#A89F8E]">Registered</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded bg-[#0A0A09]/80 border border-[#D4AF37]/25 px-4 py-3 text-xs">
              <div className="space-y-0.5">
                <span className="text-[0.64rem] uppercase tracking-[0.18em] text-[#C9A96E] block">
                  Payment &amp; Privileges
                </span>
                <p className="text-[#F8F4E9] font-medium">{formatPaymentStatusLabel(reservation)}</p>
                {reservation.appliedPromotionCode && (
                  <p className="inline-flex items-center gap-1.5 text-[#5FB889]">
                    <Tag size={12} />
                    Offer {reservation.appliedPromotionCode}
                    {reservation.discountMinor ? ` (−${formatMoney(reservation.discountMinor, reservation.currency ?? "PKR")})` : ""}
                  </p>
                )}
              </div>

              {reservation.totalMinor !== null && reservation.totalMinor !== undefined && (
                <div className="text-left sm:text-right">
                  <span className="text-[0.62rem] uppercase tracking-[0.16em] text-[#A89F8E] block">
                    Demo Stay Total
                  </span>
                  <strong className="elaris-serif text-2xl text-[#E8CF91]">
                    {formatMoney(reservation.totalMinor, reservation.currency ?? "PKR")}
                  </strong>
                </div>
              )}
            </div>
          </div>

          {/* Opaque Signed QR Verification Tile */}
          <div className={`${compact ? "md:col-span-4" : "lg:col-span-4"} flex flex-col items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#0A0A09]/90 p-4 text-center space-y-2.5`}>
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt={`Signed arrival QR code for ${reservation.bookingReference}`}
                width={152}
                height={152}
                className="rounded border border-[#D4AF37]/30"
              />
            ) : (
              <div className="h-[152px] w-[152px] rounded border border-[#D4AF37]/25 bg-[#121210] flex items-center justify-center text-[#C9A96E]">
                <QrCode size={42} />
              </div>
            )}
            <p className="inline-flex items-center gap-1.5 text-[0.68rem] uppercase tracking-[0.18em] text-[#E8CF91]">
              <ShieldCheck size={12} className="text-[#D4AF37]" />
              Signed Arrival Pass
            </p>
            <p className="text-[0.65rem] text-[#A89F8E] leading-relaxed max-w-[200px]">
              Contains an opaque HMAC-verified booking reference only—zero private email or payment details encoded.
            </p>
          </div>
        </div>

        {/* Pass Action Controls */}
        <div className="elaris-no-print pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/reservations/${reservation.id}/pass?format=ics`}
              className="inline-flex items-center gap-1.5 rounded border border-[#D4AF37]/45 bg-[#D4AF37]/12 px-3 py-2 text-xs font-medium text-[#E8CF91] hover:bg-[#D4AF37]/20 transition-colors"
            >
              <CalendarPlus size={14} />
              Add to Calendar (.ics)
            </a>
            <button
              type="button"
              onClick={handleDownloadSummary}
              className="inline-flex items-center gap-1.5 rounded border border-white/15 px-3 py-2 text-xs text-[#F8F4E9] hover:border-[#D4AF37]/50 transition-colors"
            >
              <Download size={14} />
              Download Pass
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded border border-white/15 px-3 py-2 text-xs text-[#F8F4E9] hover:border-[#D4AF37]/50 transition-colors"
            >
              <Printer size={14} />
              Print
            </button>
          </div>

          <div className="flex flex-wrap gap-3 text-xs">
            <Link href="/contact" className="text-[#A89F8E] hover:text-[#E8CF91] transition-colors">
              Contact Guest Services
            </Link>
            <Link href="/guest/bookings" className="text-[#E8CF91] hover:text-[#D4AF37] font-medium transition-colors">
              Manage All Stays →
            </Link>
          </div>
        </div>
      </motion.article>
    </div>
  );
}
