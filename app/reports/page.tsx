import Link from "next/link";
import { forbidden } from "next/navigation";
import { MatchReportForm } from "@/components/report-forms";
import { database } from "@/lib/database";
import { formatDate } from "@/lib/register";
import { requireStaff } from "@/lib/staff-session";
import { canManageStays } from "@/lib/staff-roles";

export const metadata = { title: "Lost item reports" };
export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const staff = await requireStaff();
  if (!canManageStays(staff.role)) forbidden();

  const data = await Promise.all([
    database().query<{
      id: string; guest_name: string; guest_email: string; category: string; lost_on: string;
      location: string; description: string; matched_item_id: string | null;
    }>("SELECT *, to_char(lost_on, 'YYYY-MM-DD') AS lost_on FROM lost_reports ORDER BY matched_at IS NOT NULL, submitted_at DESC"),
    database().query<{ id: string; label: string }>(`
      SELECT i.id, concat_ws(' · ', i.id, category, COALESCE(r.label, 'Lobby')) AS label
      FROM found_items i LEFT JOIN rooms r ON r.id=i.room_id
      WHERE i.donated_at IS NULL AND NOT EXISTS (SELECT 1 FROM claim_handovers h WHERE h.item_id=i.id)
      ORDER BY i.item_number DESC
    `),
  ]).catch(() => null);

  return <main className="shell page">
    <Link className="back-link" href="/">← Found items</Link>
    <div className="form-intro">
      <h1>Lost item reports</h1>
      <p>Compare what the guest reported with the register before linking a found item.</p>
    </div>
    {!data ? <p role="alert" className="database-notice">The reports couldn’t load. Check the database setup and refresh.</p> :
      data[0].rows.length === 0 ? <p className="register-notice">Guest reports will appear here after someone submits the public form.</p> :
      <div className="fields">{data[0].rows.map(report => <article className="form-panel fields" key={report.id}>
        <h2>{report.category} · {formatDate(report.lost_on + "T00:00")}</h2>
        <p>{report.guest_name} · {report.guest_email}</p>
        <p>Last seen at {report.location}</p>
        {report.description && <p className="item-description">{report.description}</p>}
        {report.matched_item_id ? <Link className="back-link" href={`/?item=${report.matched_item_id}`}>Open matched item {report.matched_item_id}</Link> :
          <MatchReportForm reportId={report.id} items={data[1].rows} />}
      </article>)}</div>}
  </main>;
}
