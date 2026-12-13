import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GuestLoginForm } from "@/components/elaris/guest-auth-forms";
import { getGuest } from "@/lib/guest-session";

export const metadata: Metadata = {
  title: "Guest Sign In",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuestLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [guest, params] = await Promise.all([getGuest(), searchParams]);
  const nextPath = params.next && params.next.startsWith("/") && !params.next.startsWith("//") ? params.next : "/guest";
  if (guest) redirect(nextPath);

  return (
    <div className="elaris-container py-16 sm:py-24 flex justify-center">
      <div className="w-full max-w-md elaris-card border-[#D4AF37]/30 p-7 sm:p-9 space-y-6">
        <div className="space-y-2">
          <p className="elaris-eyebrow">Élaris Guest Portal</p>
          <h1 className="elaris-serif text-4xl text-[#F8F4E9]">Guest Sign In</h1>
          <p className="text-xs sm:text-sm text-[#A89F8E]">
            Access your confirmed suites, AI reservations, stay history, and Left-Behind Box requests.
          </p>
        </div>

        <GuestLoginForm nextPath={nextPath} />

        <div className="pt-4 border-t border-white/10 space-y-2 text-xs text-[#A89F8E]">
          <p>
            New to Élaris Hotels?{" "}
            <Link href={`/guest/register?next=${encodeURIComponent(nextPath)}`} className="text-[#E8CF91] hover:text-[#D4AF37] font-medium">
              Create a guest account
            </Link>
          </p>
          <p>
            Hotel team member?{" "}
            <Link href="/login" className="text-[#C9A96E] hover:text-[#E8CF91]">
              Sign in to Staff Portal →
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
