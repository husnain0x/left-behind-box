import type { Metadata } from "next";
import Link from "next/link";
import { GuestPasswordResetForm } from "@/components/elaris/guest-auth-forms";

export const metadata: Metadata = {
  title: "Reset Guest Password",
  robots: { index: false, follow: false },
};

export default function GuestResetPasswordPage() {
  return (
    <div className="elaris-container py-16 sm:py-24 flex justify-center">
      <div className="w-full max-w-md elaris-card border-[#D4AF37]/30 p-7 sm:p-9 space-y-6">
        <div className="space-y-2">
          <p className="elaris-eyebrow">Account Recovery</p>
          <h1 className="elaris-serif text-4xl text-[#F8F4E9]">Reset Password</h1>
          <p className="text-xs sm:text-sm text-[#A89F8E]">
            Request a one-time secure reset token or complete your password change.
          </p>
        </div>
        <GuestPasswordResetForm />
        <p className="pt-4 border-t border-white/10 text-xs text-[#A89F8E]">
          Remembered your password?{" "}
          <Link href="/guest/login" className="text-[#E8CF91] hover:text-[#D4AF37]">
            Return to Guest Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
