import type { Metadata } from "next";
import { GuestNotificationsClient } from "@/components/elaris/guest-notifications-client";
import { GuestPortalNav } from "@/components/elaris/guest-portal-shell";
import { database } from "@/lib/database";
import { requireGuest } from "@/lib/guest-session";

export const metadata: Metadata = {
  title: "Guest Notifications",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuestNotificationsPage() {
  const guest = await requireGuest();
  const { rows } = await database().query<{
    id: string;
    type: string;
    title: string;
    body: string;
    action_href: string | null;
    read_at: Date | null;
    created_at: Date;
  }>(
    `SELECT id, type, title, body, action_href, read_at, created_at
     FROM guest_notifications
     WHERE guest_user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [guest.id],
  );

  return (
    <div className="pb-20">
      <GuestPortalNav
        guestName={guest.name}
        guestEmail={guest.email}
        unreadNotifications={rows.filter((r) => !r.read_at).length}
      />
      <div className="elaris-container pt-10">
        <GuestNotificationsClient
          initial={rows.map((r) => ({
            id: r.id,
            type: r.type,
            title: r.title,
            body: r.body,
            actionHref: r.action_href,
            readAt: r.read_at?.toISOString() ?? null,
            createdAt: r.created_at.toISOString(),
          }))}
        />
      </div>
    </div>
  );
}
