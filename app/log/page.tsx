import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { LogItemForm } from "@/components/log-item-form";
import { databaseReadMessage, listRooms, listStayChoices } from "@/lib/database";
import { requireStaff } from "@/lib/staff-session";

export const metadata: Metadata = { title: "Log an item" };
export const dynamic = "force-dynamic";

async function ItemEntry({ workspaceId }: { workspaceId: string }) {
  const result = await Promise.all([listRooms(), listStayChoices(workspaceId)]).catch(databaseReadMessage);
  if (typeof result === "string") return <p className="database-notice" role="alert">{result}</p>;
  const [rooms, stays] = result;
  return <LogItemForm rooms={rooms} stays={stays} />;
}

export default async function LogItemPage() {
  const staff = await requireStaff();
  return (
    <main className="shell page log-page">
      <Link href="/items" className="back-link">
        <ArrowLeft aria-hidden="true" size={17} />
        Found items
      </Link>
      <div className="form-intro">
        <h1>Log an item</h1>
        <p>Record what was found, optional matching traits, and where staff can retrieve it.</p>
      </div>
      <ItemEntry workspaceId={staff.workspaceId} />
    </main>
  );
}
