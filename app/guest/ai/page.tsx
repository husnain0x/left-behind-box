import type { Metadata } from "next";
import { GuestPortalNav } from "@/components/elaris/guest-portal-shell";
import { ReservationWorkbench } from "@/components/elaris/reservation-workbench";
import { database } from "@/lib/database";
import { requireGuest } from "@/lib/guest-session";
import { addDaysIso, getHotelTodayIso, listRoomTypesWithGallery } from "@/lib/reservations/engine";

export const metadata: Metadata = {
  title: "AI Reservation Concierge",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuestAiReservationPage() {
  const guest = await requireGuest();
  const [roomTypes, todayIso, recentRuns] = await Promise.all([
    listRoomTypesWithGallery(),
    getHotelTodayIso().catch(() => new Date().toISOString().slice(0, 10)),
    database().query<{
      id: string;
      prompt_text: string;
      mode: string;
      status: string;
      model_name: string;
      created_at: Date;
    }>(
      `SELECT id, prompt_text, mode, status, model_name, created_at
       FROM ai_reservation_runs
       WHERE guest_user_id = $1
       ORDER BY created_at DESC
       LIMIT 6`,
      [guest.id],
    ),
  ]);

  return (
    <div className="pb-20">
      <GuestPortalNav guestName={guest.name} guestEmail={guest.email} />
      <div className="elaris-container pt-10 space-y-12">
        <ReservationWorkbench
          roomTypes={roomTypes}
          guest={{ id: guest.id, name: guest.name, email: guest.email }}
          todayIso={todayIso}
          initialMode="ai"
          initialCheckIn={addDaysIso(todayIso, 2)}
          initialCheckOut={addDaysIso(todayIso, 4)}
          initialAdults={2}
          initialChildren={0}
          initialRoomTypeId=""
          initialPrompt=""
        />

        {recentRuns.rows.length > 0 && (
          <section className="space-y-4">
            <h2 className="elaris-serif text-3xl text-[#F8F4E9]">Recent AI Concierge History</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {recentRuns.rows.map((run) => (
                <div key={run.id} className="elaris-card p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-[#C9A96E]">
                    <span>{run.model_name} ({run.mode})</span>
                    <span className="uppercase tracking-wider">{run.status.replace("_", " ")}</span>
                  </div>
                  <p className="text-sm text-[#F8F4E9]">“{run.prompt_text}”</p>
                  <p className="text-[#A89F8E]">{run.created_at.toISOString().slice(0, 16).replace("T", " ")} UTC</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
