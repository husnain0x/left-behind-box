import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck, Sparkles, Tag } from "lucide-react";
import { GuestRegisterForm } from "@/components/elaris/guest-auth-forms";
import { getGuest } from "@/lib/guest-session";
import { getPromotionByCodeOrId } from "@/lib/promotions/engine";

export const metadata: Metadata = {
  title: "Join Élaris Hotels — Your Extraordinary Stay Begins Here",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuestRegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [guest, params, welcomeOffer] = await Promise.all([
    getGuest(),
    searchParams,
    getPromotionByCodeOrId("WELCOME10").catch(() => null),
  ]);
  const nextPath = params.next && params.next.startsWith("/") && !params.next.startsWith("//") ? params.next : "/guest";
  if (guest) redirect(nextPath);

  return (
    <div className="elaris-container py-10 sm:py-16">
      <div className="mx-auto max-w-5xl grid gap-7 lg:grid-cols-12 items-start">
        {/* Luxury Welcome Privilege Column */}
        <aside className="lg:col-span-5 elaris-pass-surface rounded-md p-6 sm:p-8 space-y-5">
          <p className="elaris-eyebrow">Élaris Guest Membership</p>
          <h1 className="elaris-serif text-3xl sm:text-4xl text-[#F8F4E9] leading-tight">
            Your Extraordinary Stay <span className="italic text-[#E8CF91]">Begins Here.</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#D8D1C3] leading-relaxed">
            Create your private Élaris guest account to unlock curated welcome savings, faster guided reservations,
            digital reservation passes, and integrated Left-Behind Box guest care.
          </p>

          {welcomeOffer && welcomeOffer.isActive && (
            <div className="rounded-md border border-[#D4AF37]/45 bg-[#0D0D0C]/90 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[0.68rem] uppercase tracking-[0.18em] text-[#E8CF91] font-semibold">
                  <Tag size={12} className="text-[#D4AF37]" />
                  {welcomeOffer.badgeLabel}
                </span>
                <span className="font-mono text-xs text-[#D4AF37]">{welcomeOffer.code}</span>
              </div>
              <p className="text-sm font-medium text-[#F8F4E9]">{welcomeOffer.tagline}</p>
              <p className="text-[0.72rem] text-[#A89F8E] leading-relaxed">{welcomeOffer.termsSummary}</p>
            </div>
          )}

          <ul className="space-y-2.5 text-xs text-[#D8D1C3] pt-1">
            <li className="flex items-start gap-2.5">
              <Sparkles size={14} className="text-[#D4AF37] mt-0.5 shrink-0" />
              <span>Save suite preferences, favourite categories, and AI concierge history.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck size={14} className="text-[#D4AF37] mt-0.5 shrink-0" />
              <span>No payment card or passport details requested during registration.</span>
            </li>
          </ul>
        </aside>

        {/* Clean Minimal Signup Card */}
        <div className="lg:col-span-7 elaris-card border-[#D4AF37]/30 p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h2 className="elaris-serif text-3xl text-[#F8F4E9]">Create Guest Account</h2>
            <p className="text-xs text-[#A89F8E]">
              Takes under 30 seconds · Supports browser password managers securely.
            </p>
          </div>

          <GuestRegisterForm nextPath={nextPath} />

          <p className="pt-4 border-t border-white/10 text-xs text-[#A89F8E]">
            Already have an Élaris guest account?{" "}
            <Link href={`/guest/login?next=${encodeURIComponent(nextPath)}`} className="text-[#E8CF91] hover:text-[#D4AF37] font-medium">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
