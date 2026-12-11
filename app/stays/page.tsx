import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { ArrowLeft, DoorOpen } from "lucide-react";

import { GuestStayForm } from "@/components/guest-stay-form";
import { StayDeleteButton } from "@/components/stay-delete-button";
import { StayTimes } from "@/components/stay-times";
import { databaseReadMessage, listGuestStays, listRooms } from "@/lib/database";
import { canManageStays } from "@/lib/staff-roles";
import { requireStaff } from "@/lib/staff-session";

export const metadata: Metadata = { title: "Guest stays" };
export const dynamic = "force-dynamic";

async function StayRegister({ workspaceId }: { workspaceId: string }) {
  const result = await Promise.all([listRooms(), listGuestStays(workspaceId)]).catch(databaseReadMessage);
  if (typeof result === "string") return <p className="database-notice" role="alert">{result}</p>;
  const [rooms, stays] = result;
  return (
    <div className="form-columns stay-columns">
      <div className="room-groups">
        {rooms.map((room) => {
          const roomStays = stays.filter((stay) => stay.room === room.id);
          return (
            <section className="form-panel" key={room.id} aria-labelledby={`room-heading-${room.id}`}>
              <div className="form-panel-header">
                <span className="section-icon"><DoorOpen aria-hidden="true" size={19} strokeWidth={1.75} /></span>
                <h2 id={`room-heading-${room.id}`}>{room.label}</h2>
                <span className="item-count">{roomStays.length} {roomStays.length === 1 ? "stay" : "stays"}</span>
              </div>
              {roomStays.length ? (
                <ul className="room-stay-list">
                  {roomStays.map((stay) => (
                    <li key={stay.id}>
                      <div className="guest-contact">
                        <strong>{stay.guest}</strong>
                        <p>{stay.email}</p>
                        <StayDeleteButton stayId={stay.id} guestName={stay.guest} />
                      </div>
                      <StayTimes stay={stay} />
                    </li>
                  ))}
                </ul>
              ) : <p className="register-notice">No stays logged for this room.</p>}
            </section>
          );
        })}
      </div>
      <GuestStayForm rooms={rooms} />
    </div>
  );
}

export default async function GuestStaysPage() {
  const staff = await requireStaff();
  if (!canManageStays(staff.role)) forbidden();
  return (
    <main className="shell page">
      <Link href="/dashboard" className="back-link">
        <ArrowLeft aria-hidden="true" size={17} />
        Dashboard
      </Link>
      <div className="form-intro">
        <h1>Guest stays</h1>
        <p>View stays by room and manage guest contacts for lost property matching.</p>
      </div>
      <StayRegister workspaceId={staff.workspaceId} />
    </main>
  );
}
