import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintLabel } from "@/components/print-label";
import { itemIdPattern } from "@/lib/claims";
import { database } from "@/lib/database";
import { requireStaff } from "@/lib/staff-session";

export const metadata = { title: "Staff QR label", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function LabelPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  const { id } = await params;
  if (!itemIdPattern.test(id) ||
      !(await database().query("SELECT 1 FROM found_items WHERE id=$1 AND workspace_id=$2", [id, staff.workspaceId])).rowCount) notFound();
  return <main className="shell page label-page">
    <Link className="back-link" href={`/items?item=${id}`}>← Item details</Link>
    <section className="form-panel label-panel">
      <div className="printed-label">
        <p>Left-Behind Box</p>
        <h1>{id}</h1>
        <PrintLabel id={id} />
      </div>
      <p className="label-instructions">Scan to open the item after signing in to the staff register.</p>
    </section>
  </main>;
}
