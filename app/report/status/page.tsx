import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ReportStatusClient } from "@/components/report-status-client";

export const metadata: Metadata = {
  title: "Lost report status",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default function ReportStatusPage() {
  return (
    <main className="shell page">
      <Link href="/" className="back-link">
        <ArrowLeft aria-hidden="true" size={17} />
        Back to overview
      </Link>
      <section className="form-panel guest-claim" style={{ marginTop: 12 }}>
        <div className="guest-claim-heading">
          <h1>Lost report status</h1>
          <p>Check your report status or respond safely if hotel staff requested clarifying details.</p>
        </div>
        <ReportStatusClient />
      </section>
    </main>
  );
}
