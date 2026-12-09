import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { LogItemForm } from "@/components/log-item-form";
import { databaseReadMessage, listRooms, listStayChoices } from "@/lib/database";
import { requireStaff } from "@/lib/staff-session";

export const metadata: Metadata = { title: "Log an item" };
export const dynamic = "force-dynamic";

async function ItemEntry() {
  const result = await Promise.all([listRooms(), listStayChoices()]).catch(databaseReadMessage);
  if (typeof result === "string") return <p className="database-notice" role="alert">{result}</p>;
  const [rooms, stays] = result;
  return <LogItemForm rooms={rooms} stays={stays} />;
}

export default async function LogItemPage() {
  await requireStaff();
  return (
    <main className="shell page log-page">
      <Link href="/" className="back-link">
        <ArrowLeft aria-hidden="true" size={17} />
        Found items
      </Link>
      <div className="form-intro">
        <h1>Log an item</h1>
        <p>Record what was found and where staff can retrieve it.</p>
      </div>
      <ItemEntry />
    </main>
  );
}
