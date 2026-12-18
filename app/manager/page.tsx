import Link from "next/link";
import { forbidden } from "next/navigation";
import { requireStaff } from "@/lib/staff-session";
import { canManageCustody } from "@/lib/staff-roles";
import { readDashboard } from "@/lib/manager-dashboard";
import { dashboardBuckets, deadlineStatus, hotelDate, type DashboardBucket } from "@/lib/custody";
import { DashboardRefresh, CustodyDecision, HoldDefault } from "@/components/manager-controls";

export const metadata = { title: "Manager dashboard" };
export const dynamic = "force-dynamic";

export default async function ManagerPage({ searchParams }: { searchParams: Promise<{ list?: string }> }) {
  const staff = await requireStaff();
  if (!canManageCustody(staff.role)) forbidden();
  const { list } = await searchParams;
  const buckets = Object.keys(dashboardBuckets) as DashboardBucket[];
  const active = buckets.find((bucket) => bucket === list) ?? "claims";
  const data = await readDashboard(staff.workspaceId).catch(() => null);
  const rows = data?.rows.filter(({ bucket }) => bucket === active);

  return (
    <main className="shell page">
      <Link className="back-link" href="/dashboard">← Dashboard</Link>
      <div className="form-intro"><h1>Manager custody queues</h1><p>Review claims, resolve disputes, approve restricted releases, and manage donation holds.</p></div>
      {!data || !rows ? <p className="database-notice" role="alert">The dashboard could not load. Check that database setup has run, then refresh.</p> : <>
        <DashboardRefresh asOf={data.asOf} transition={data.nextTransition} />
        <nav className="dashboard-counts" aria-label="Item queues">
          {buckets.map((bucket) => <Link key={bucket} href={`/manager?list=${bucket}`} prefetch={false}
            aria-current={active === bucket ? "page" : undefined}>
            <strong>{data.rows.filter((row) => row.bucket === bucket).length}</strong>
            <span>{dashboardBuckets[bucket]}</span>
          </Link>)}
        </nav>
        <section className="register-panel" aria-labelledby="queue-heading">
          <div className="register-panel-header"><h2 id="queue-heading">{dashboardBuckets[active]}</h2></div>
          {!rows.length ? <p className="register-notice">There are no items in this list.</p> :
            <ul className="dashboard-list">
              {rows.map((row) => <li key={row.id}>
                <div className="dashboard-item">
                  <Link href={`/items?item=${row.id}`} aria-label={`Open details for ${row.id}`}>{row.id}</Link>
                  <span>{row.location}</span><span className="shelf-text">{row.shelf}</span>
                  {row.deadline ? <span className={active === "pickup" && row.deadline <= data.asOf ? "error-text" : undefined}>
                    {hotelDate(row.deadline)}<br /><strong>{deadlineStatus(row.deadline, data.asOf)}</strong>
                  </span> : <span>{row.reason ?? "Review pending"}</span>}
                  <span className="dashboard-description">{row.description}</span>
                </div>
                {active === "donation" && <CustodyDecision id={row.id} />}
              </li>)}
            </ul>}
        </section>
        <HoldDefault days={data.defaultDays} />
      </>}
    </main>
  );
}
