import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AiHistoryClient } from "@/components/ai-history-client";
import { canUseAiMatching } from "@/lib/staff-roles";
import { requireStaff } from "@/lib/staff-session";

export const metadata: Metadata = { title: "AI matching history" };
export const dynamic = "force-dynamic";

export default async function AiHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ run?: string }>;
}) {
  const staff = await requireStaff();
  if (!canUseAiMatching(staff.role)) forbidden();
  const { run } = await searchParams;

  return (
    <main className="shell page">
      <Link className="back-link" href="/dashboard">
        <ArrowLeft aria-hidden="true" size={17} /> Dashboard
      </Link>
      <div className="form-intro">
        <h1>AI matching history</h1>
        <p>Search, filter, and audit past semantic matching runs, prompt versions, ambiguity outcomes, and staff feedback.</p>
      </div>
      <AiHistoryClient key={run ?? "all"} initialHighlightRun={run} />
    </main>
  );
}
