import type { Metadata } from "next";
import { PublicReportForm } from "@/components/report-forms";

export const metadata: Metadata = { title: "Report a lost item" };

export default function ReportPage() {
  return <main className="shell page">
    <section className="form-panel guest-claim">
      <div className="guest-claim-heading">
        <h1>Report a lost item</h1>
        <p>Tell the hotel what you’re looking for and how to reach you.</p>
      </div>
      <PublicReportForm />
    </section>
  </main>;
}
