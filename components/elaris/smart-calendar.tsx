"use client";

import { useEffect, useMemo, useState } from "react";
import { DayPicker, type DateRange, type DayButtonProps } from "react-day-picker";
import "react-day-picker/style.css";
import { addDays, format, parseISO } from "date-fns";
import { Calendar, Loader2, Sparkles } from "lucide-react";
import { formatCompactMoney, formatMoney } from "@/lib/pricing/money";
import type { CalendarDayInfo } from "@/lib/pricing/engine";

interface SmartAvailabilityCalendarProps {
  todayIso: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  childrenCount: number;
  roomTypeId?: string;
  onSelectRange: (checkIn: string, checkOut: string) => void;
}

export function SmartAvailabilityCalendar({
  todayIso,
  checkInDate,
  checkOutDate,
  adults,
  childrenCount,
  roomTypeId,
  onSelectRange,
}: SmartAvailabilityCalendarProps) {
  const [days, setDays] = useState<CalendarDayInfo[]>([]);
  const [currency, setCurrency] = useState("PKR");
  const [bookedWeekends, setBookedWeekends] = useState<Array<{ friday: string; sunday: string }>>([]);
  const fetchKey = `${todayIso}|${adults}|${childrenCount}|${roomTypeId ?? ""}`;
  const [loadedKey, setLoadedKey] = useState<string>("");
  const loading = loadedKey !== fetchKey;

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({
      start: todayIso,
      days: "62",
      adults: String(adults),
      children: String(childrenCount),
      ...(roomTypeId ? { roomTypeId } : {}),
    });
    fetch(`/api/rooms/calendar?${qs.toString()}`)
      .then((r) => r.json())
      .then(
        (data: {
          days?: CalendarDayInfo[];
          currency?: string;
          bookedWeekendRanges?: Array<{ friday: string; sunday: string }>;
        }) => {
          if (!active) return;
          setDays(data.days ?? []);
          if (data.currency) setCurrency(data.currency);
          setBookedWeekends(data.bookedWeekendRanges ?? []);
        },
      )
      .catch(() => {})
      .finally(() => {
        if (active) setLoadedKey(fetchKey);
      });
    return () => {
      active = false;
    };
  }, [todayIso, adults, childrenCount, roomTypeId, fetchKey]);

  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);

  const unavailableDates = useMemo(
    () => days.filter((d) => !d.isAvailable).map((d) => parseISO(d.date)),
    [days],
  );

  const selectedRange: DateRange | undefined =
    checkInDate && checkOutDate
      ? { from: parseISO(checkInDate), to: parseISO(checkOutDate) }
      : checkInDate
        ? { from: parseISO(checkInDate), to: undefined }
        : undefined;

  // Compute quick shortcuts (Next Available Weekend, 3-Night Extended Stay, 14+ Days Advance)
  const shortcuts = useMemo(() => {
    const today = parseISO(todayIso);
    const items: Array<{ label: string; badge: string; checkIn: string; checkOut: string }> = [];

    // Find next open Friday (day 5)
    for (let offset = 1; offset <= 21; offset++) {
      const d = addDays(today, offset);
      if (d.getDay() === 5) {
        const fri = format(d, "yyyy-MM-dd");
        const sun = format(addDays(d, 2), "yyyy-MM-dd");
        const friInfo = byDate.get(fri);
        if (!friInfo || friInfo.isAvailable) {
          items.push({
            label: "Weekend Escape",
            badge: "Fri → Sun",
            checkIn: fri,
            checkOut: sun,
          });
          break;
        }
      }
    }

    items.push({
      label: "3-Night Stay",
      badge: "STAY3SAVE12",
      checkIn: format(addDays(today, 3), "yyyy-MM-dd"),
      checkOut: format(addDays(today, 6), "yyyy-MM-dd"),
    });

    items.push({
      label: "14+ Days Ahead",
      badge: "EARLY15 · 15% Off",
      checkIn: format(addDays(today, 16), "yyyy-MM-dd"),
      checkOut: format(addDays(today, 18), "yyyy-MM-dd"),
    });

    return items;
  }, [todayIso, byDate]);

  // Estimate subtotal from calendar lowest rates for selected span
  const estimatedStay = useMemo(() => {
    if (!checkInDate || !checkOutDate || checkInDate >= checkOutDate) return null;
    let nights = 0;
    let estMinor = 0;
    let weekendNights = 0;
    let cursor = parseISO(checkInDate);
    const end = parseISO(checkOutDate);
    while (cursor < end && nights < 60) {
      const iso = format(cursor, "yyyy-MM-dd");
      const info = byDate.get(iso);
      if (info?.lowestNightlyMinor) estMinor += info.lowestNightlyMinor;
      if (info?.isWeekend) weekendNights += 1;
      nights += 1;
      cursor = addDays(cursor, 1);
    }
    return { nights, estMinor, weekendNights };
  }, [checkInDate, checkOutDate, byDate]);

  function CustomDayButton(props: DayButtonProps) {
    const { day, modifiers, ...buttonProps } = props;
    const iso = format(day.date, "yyyy-MM-dd");
    const info = byDate.get(iso);
    const isSoldOut = info && !info.isAvailable;

    return (
      <button
        {...buttonProps}
        title={
          info
            ? `${iso} · ${
                info.isAvailable
                  ? `${info.availableCount} eligible room(s) · Demo from ${
                      info.lowestNightlyMinor ? formatMoney(info.lowestNightlyMinor, info.currency) : "—"
                    }${info.isWeekend ? " (Weekend Rate)" : ""}`
                  : "No eligible rooms available"
              }`
            : iso
        }
        className={`${buttonProps.className ?? ""} relative flex flex-col items-center justify-center leading-none ${
          isSoldOut ? "line-through opacity-35" : ""
        }`}
      >
        <span className="text-[0.8rem] font-medium">{day.date.getDate()}</span>
        {info && info.isAvailable && info.lowestNightlyMinor && (
          <span
            className={`text-[0.55rem] mt-0.5 tracking-tight ${
              modifiers.range_start || modifiers.range_end
                ? "text-[#0D0D0D]/80 font-semibold"
                : info.isWeekend
                  ? "text-[#E8CF91]"
                  : "text-[#A89F8E]"
            }`}
          >
            {formatCompactMoney(info.lowestNightlyMinor, info.currency)}
          </span>
        )}
        {info?.isAvailable && info.hasEligibleOffer && !modifiers.range_start && !modifiers.range_end && (
          <span
            className="absolute top-1 right-1 h-1 w-1 rounded-full bg-[#D4AF37]"
            aria-hidden="true"
          />
        )}
      </button>
    );
  }

  return (
    <div className="elaris-card elaris-daypicker border-[#D4AF37]/30 p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Calendar size={16} className="text-[#D4AF37]" />
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-[#C9A96E]">Intelligent Availability Calendar</p>
            <p className="text-[0.72rem] text-[#A89F8E]">
              Live PostgreSQL availability with starting nightly demonstration rates ({currency}).
            </p>
          </div>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#E8CF91]">
            <Loader2 size={13} className="animate-spin" /> Refreshing rates…
          </span>
        )}
      </div>

      {/* Quick Booking Shortcuts */}
      <div className="flex flex-wrap gap-2">
        {shortcuts.map((sc) => (
          <button
            key={sc.label}
            type="button"
            onClick={() => onSelectRange(sc.checkIn, sc.checkOut)}
            className="rounded border border-[#D4AF37]/30 bg-[#0D0D0C] px-3 py-1.5 text-left hover:border-[#D4AF37] transition-colors"
          >
            <span className="text-xs font-medium text-[#F8F4E9] block">{sc.label}</span>
            <span className="text-[0.65rem] text-[#C9A96E]">
              {sc.badge} · {sc.checkIn.slice(5)} → {sc.checkOut.slice(5)}
            </span>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 overflow-x-auto">
          <DayPicker
            mode="range"
            selected={selectedRange}
            disabled={[{ before: parseISO(todayIso) }, ...unavailableDates]}
            components={{ DayButton: CustomDayButton }}
            onSelect={(range) => {
              if (range?.from && range?.to) {
                const cIn = format(range.from, "yyyy-MM-dd");
                const cOut = format(range.to, "yyyy-MM-dd");
                if (cIn < cOut) onSelectRange(cIn, cOut);
                else onSelectRange(cIn, format(addDays(range.from, 1), "yyyy-MM-dd"));
              } else if (range?.from) {
                const cIn = format(range.from, "yyyy-MM-dd");
                onSelectRange(cIn, format(addDays(range.from, 1), "yyyy-MM-dd"));
              }
            }}
          />
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="rounded bg-[#0B0B0A] border border-white/10 p-4 space-y-2.5">
            <p className="text-[0.68rem] uppercase tracking-[0.18em] text-[#C9A96E]">Selected Window</p>
            <p className="elaris-serif text-2xl text-[#F8F4E9]">
              {checkInDate} → {checkOutDate}
            </p>
            {estimatedStay && (
              <div className="text-xs text-[#D8D1C3] space-y-1">
                <p>
                  {estimatedStay.nights} {estimatedStay.nights === 1 ? "night" : "nights"}
                  {estimatedStay.weekendNights > 0 ? ` · includes ${estimatedStay.weekendNights} weekend night(s)` : " · weekday stay"}
                </p>
                {estimatedStay.estMinor > 0 && (
                  <p className="text-[#E8CF91] font-medium">
                    Estimated room total from {formatMoney(estimatedStay.estMinor, currency)} (before taxes/offers)
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Calendar Legend */}
          <div className="grid grid-cols-2 gap-2 text-[0.7rem] text-[#A89F8E]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#D4AF37]" /> Selected Dates
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#D4AF37]" /> Offer Eligible
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[#E8CF91] font-semibold">50k</span> Weekend Rate
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="line-through opacity-50">18</span> Unavailable
            </span>
          </div>

          {bookedWeekends.length > 0 && (
            <div className="rounded border border-[#D4AF37]/30 bg-[#14130F] p-3.5 text-xs space-y-1">
              <p className="inline-flex items-center gap-1.5 font-medium text-[#E8CF91]">
                <Sparkles size={13} /> Popular Weekend Dates Fully Reserved
              </p>
              <p className="text-[#A89F8E] leading-relaxed">
                Weekend starting {bookedWeekends[0].friday} has no eligible openings for this filter. Try shifting by one day or reserving an upcoming weekend in advance.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
