import type { Metadata } from "next";
import { HomeExperience } from "@/components/elaris/home-experience";
import { listActivePromotions } from "@/lib/promotions/engine";
import { addDaysIso, getHotelTodayIso, listRoomTypesWithGallery } from "@/lib/reservations/engine";

export const metadata: Metadata = {
  title: "Élaris Hotels — Every Stay, Extraordinary.",
  description:
    "An exclusive luxury hotel experience with real-time PostgreSQL suite availability, dynamic demonstration pricing, curated offers, Level 3 AI reservation guidance, and Left-Behind Box guest care.",
};

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [roomTypes, promotions, todayIso] = await Promise.all([
    listRoomTypesWithGallery().catch(() => []),
    listActivePromotions().catch(() => []),
    getHotelTodayIso().catch(() => new Date().toISOString().slice(0, 10)),
  ]);

  const defaultCheckIn = addDaysIso(todayIso, 2);
  const defaultCheckOut = addDaysIso(todayIso, 4);

  return (
    <HomeExperience
      roomTypes={roomTypes}
      promotions={promotions.slice(0, 3)}
      defaultCheckIn={defaultCheckIn}
      defaultCheckOut={defaultCheckOut}
    />
  );
}
