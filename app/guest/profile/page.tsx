import type { Metadata } from "next";
import { GuestPortalNav } from "@/components/elaris/guest-portal-shell";
import { GuestProfileClient } from "@/components/elaris/guest-profile-client";
import { requireGuest } from "@/lib/guest-session";

export const metadata: Metadata = {
  title: "Guest Profile & Account Settings",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuestProfilePage() {
  const guest = await requireGuest();
  return (
    <div className="pb-20">
      <GuestPortalNav guestName={guest.name} guestEmail={guest.email} />
      <div className="elaris-container pt-10">
        <GuestProfileClient guest={guest} />
      </div>
    </div>
  );
}
