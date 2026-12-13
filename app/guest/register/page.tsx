import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GuestRegisterForm } from "@/components/elaris/guest-auth-forms";
import { getGuest } from "@/lib/guest-session";

export const metadata: Metadata = {
  title: "Create Guest Account",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuestRegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [guest, params] = await Promise.all([getGuest(), searchParams]);
  const nextPath = params.next && params.next.startsWith("/") && !params.next.startsWith("//") ? params.next : "/guest";
  if (guest) redirect(nextPath);

  return (
    <div className="elaris-container py-14 sm:py-20 flex justify-center">
      <div className="w-full max-w-xl elaris-card border-[#D4AF37]/30 p-7 sm:p-9 space-y-6">
        <div className="space-y-2">
          <p className="elaris-eyebrow">Join Élaris Hotels</p>
          <h1 className="elaris-serif text-4xl text-[#F8F4E9]">Create Guest Account</h1>
          <p className="text-xs sm:text-sm text-[#A89F8E]">
            Book suites with instant database confirmation, save room preferences, and manage stay history privately.
          </p>
        </div>

        <GuestRegisterForm nextPath={nextPath} />

        <p className="pt-4 border-t border-white/10 text-xs text-[#A89F8E]">
          Already have an Élaris guest account?{" "}
          <Link href={`/guest/login?next=${encodeURIComponent(nextPath)}`} className="text-[#E8CF91] hover:text-[#D4AF37] font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
