import type { Metadata } from "next";
import { ReservationWorkbench } from "@/components/elaris/reservation-workbench";
import { getGuest } from "@/lib/guest-session";
import { addDaysIso, getHotelTodayIso, listRoomTypesWithGallery } from "@/lib/reservations/engine";

export const metadata: Metadata = {
  title: "Reserve Your Stay & AI Concierge",
  description:
    "Book Élaris Hotels rooms directly or with our Level 3 Gemini AI Reservation Concierge backed by real-time PostgreSQL anti-double-booking availability.",
};

export const dynamic = "force-dynamic";

export default async function ReservePage({
  searchParams,
}: {
  searchParams: Promise<{
    mode?: string;
    checkIn?: string;
    checkOut?: string;
    adults?: string;
    children?: string;
    roomTypeId?: string;
    prompt?: string;
    promo?: string;
  }>;
}) {
  const [params, roomTypes, guest, todayIso] = await Promise.all([
    searchParams,
    listRoomTypesWithGallery(),
    getGuest(),
    getHotelTodayIso().catch(() => new Date().toISOString().slice(0, 10)),
  ]);

  const initialMode = params.mode === "ai" || Boolean(params.prompt) ? "ai" : "direct";
  const initialCheckIn = params.checkIn && /^\d{4}-\d{2}-\d{2}$/.test(params.checkIn) ? params.checkIn : addDaysIso(todayIso, 2);
  const initialCheckOut = params.checkOut && /^\d{4}-\d{2}-\d{2}$/.test(params.checkOut) ? params.checkOut : addDaysIso(todayIso, 4);
  const initialAdults = Math.max(1, Math.min(8, Number.parseInt(params.adults ?? "2", 10) || 2));
  const initialChildren = Math.max(0, Math.min(6, Number.parseInt(params.children ?? "0", 10) || 0));

  return (
    <div className="pb-24">
      <section className="border-b border-[#D4AF37]/20 bg-[#0A0A0A] py-10 sm:py-14">
        <div className="elaris-container space-y-2.5 max-w-3xl">
          <p className="elaris-eyebrow">Élaris Guided Concierge</p>
          <h1 className="elaris-serif elaris-heading-section font-medium text-[#F8F4E9]">
            Reserve Your Stay
          </h1>
          <p className="text-xs sm:text-sm md:text-base text-[#D8D1C3] leading-relaxed">
            Plan your escape in six effortless steps—with live PostgreSQL availability, dynamic demonstration rates,
            server-validated offers, temporary checkout holds, and hosted sandbox checkout.
          </p>
        </div>
      </section>

      <section className="elaris-container pt-8">
        <ReservationWorkbench
          roomTypes={roomTypes}
          guest={guest ? { id: guest.id, name: guest.name, email: guest.email } : null}
          todayIso={todayIso}
          initialMode={initialMode}
          initialCheckIn={initialCheckIn}
          initialCheckOut={initialCheckOut}
          initialAdults={initialAdults}
          initialChildren={initialChildren}
          initialRoomTypeId={params.roomTypeId ?? ""}
          initialPrompt={params.prompt ?? ""}
          initialPromoCode={params.promo ?? ""}
          hasExplicitSearch={Boolean(params.checkIn)}
        />
      </section>
    </div>
  );
}
