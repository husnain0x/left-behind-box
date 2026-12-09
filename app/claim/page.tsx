import type { Metadata } from "next";
import { ClaimForm } from "@/components/claim-form";

export const metadata: Metadata = { title: "Lost property claim", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default function ClaimPage() {
  return (
    <main className="shell page">
      <section className="form-panel guest-claim" aria-labelledby="guest-claim-title">
        <div className="guest-claim-heading"><h1 id="guest-claim-title">Lost property claim</h1></div>
        <ClaimForm />
      </section>
    </main>
  );
}
