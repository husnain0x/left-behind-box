import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ProfileForm } from "@/components/profile-form";
import { getDailyAiUsage } from "@/lib/rate-limit";
import { staffRoleLabels } from "@/lib/staff-roles";
import { requireStaff } from "@/lib/staff-session";

export const metadata: Metadata = { title: "Profile & settings" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await requireStaff();
  const aiUsage = await getDailyAiUsage(user.id, user.aiDailyLimit);

  return (
    <main className="shell page">
      <Link href="/dashboard" className="back-link">
        <ArrowLeft aria-hidden="true" size={17} />
        Dashboard
      </Link>
      <div className="form-intro">
        <h1>Profile &amp; settings</h1>
        <p>Manage your display name, language preferences, password, and daily AI allowance.</p>
      </div>
      <ProfileForm
        initialName={user.name}
        email={user.email}
        roleLabel={staffRoleLabels[user.role]}
        workspaceScope={user.role === "sandbox" ? "Isolated evaluator workspace" : "Hotel main register"}
        initialLanguage={user.preferredLanguage}
        aiUsage={{ used: aiUsage.used, limit: aiUsage.limit, remaining: aiUsage.remaining }}
      />
    </main>
  );
}
