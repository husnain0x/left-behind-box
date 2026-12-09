import { formatDate, formatTime, type Stay } from "@/lib/register";

export function StayTimes({ stay }: { stay: Pick<Stay, "checkIn" | "checkout"> }) {
  return (
    <span className="stay-times">
      <span><span>Check-in</span> <time dateTime={stay.checkIn}>{formatDate(stay.checkIn)} · {formatTime(stay.checkIn)}</time></span>
      <span><span>Checkout</span> <time dateTime={stay.checkout}>{formatDate(stay.checkout)} · {formatTime(stay.checkout)}</time></span>
    </span>
  );
}
