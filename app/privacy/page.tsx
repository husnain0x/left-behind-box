import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy & AI Data Policy",
  description:
    "How Élaris Hotels and Left-Behind Box protect guest accounts, reservations, private found-item photos, and Google Gemini AI requests.",
};

export default function PrivacyPage() {
  return (
    <div className="pb-24">
      <section className="border-b border-[#D4AF37]/20 bg-[#0A0A0A] py-14 sm:py-20">
        <div className="elaris-container max-w-3xl space-y-3">
          <p className="elaris-eyebrow">Data Governance</p>
          <h1 className="elaris-serif text-4xl sm:text-5xl font-medium text-[#F8F4E9]">
            Privacy &amp; AI Data Policy
          </h1>
          <p className="text-sm text-[#A89F8E]">
            What data Élaris Hotels &amp; Left-Behind Box collects, how Google Gemini is grounded safely, and how access boundaries are enforced.
          </p>
        </div>
      </section>

      <div className="elaris-container pt-12 max-w-4xl space-y-6 text-sm text-[#D8D1C3] leading-relaxed">
        <section className="elaris-card p-7 space-y-3">
          <h2 className="elaris-serif text-2xl text-[#F8F4E9]">1. Data Collected &amp; Isolation</h2>
          <p>
            <strong className="text-[#F8F4E9]">Guest Accounts &amp; Reservations:</strong> Name, email address, optional
            phone number, stay dates, room preferences, and reservation history are stored in isolated guest tables
            (`guest_users`, `guest_profiles`, `reservations`) with separate `elaris-guest` session cookies and scrypt
            password hashing. Guests can only view and modify their own bookings.
          </p>
          <p>
            <strong className="text-[#F8F4E9]">Left-Behind Box &amp; Staff Accounts:</strong> Hotel staff authentication
            (`staff_users`) is completely isolated from guest sign-ups. Found-item photos are stored privately in Vercel
            Blob and served exclusively through authenticated server proxies (`Cache-Control: no-store`).
          </p>
        </section>

        <section className="elaris-card p-7 space-y-3">
          <h2 className="elaris-serif text-2xl text-[#F8F4E9]">2. How Google Gemini AI Processes Requests</h2>
          <ul className="space-y-2 list-disc pl-5 text-[#A89F8E]">
            <li>All Gemini calls run strictly server-side — API credentials are never sent to the browser.</li>
            <li>For <strong className="text-[#F8F4E9]">AI Reservations</strong>, only room attributes and your stated stay preferences are shared; other guests’ names, occupancy identities, and operational logs are never sent to the model.</li>
            <li>For <strong className="text-[#F8F4E9]">Left-Behind Box</strong>, guest emails, shelf codes, and claim tokens are stripped before inference, and a deterministic privacy guardrail blocks hidden hotel details or credential requests from clarifying questions.</li>
            <li>Never submit device PINs, passwords, payment card numbers, or passport numbers in any text field.</li>
          </ul>
        </section>

        <section className="elaris-card p-7 space-y-3">
          <h2 className="elaris-serif text-2xl text-[#F8F4E9]">3. Human Verification &amp; Email Safeguards</h2>
          <p>
            AI never independently confirms a reservation or releases property. In demonstration mode, outbound Resend
            notifications remain restricted to the configured demo allowlist while in-app notifications are recorded
            inside your Guest Portal.
          </p>
        </section>

        <section className="elaris-card p-7 space-y-3">
          <h2 className="elaris-serif text-2xl text-[#F8F4E9]">4. Payment Privacy, Hosted Checkout &amp; Digital Passes</h2>
          <ul className="space-y-2 list-disc pl-5 text-[#A89F8E]">
            <li>
              <strong className="text-[#F8F4E9]">Zero Raw Card Storage:</strong> Élaris Hotels uses a provider-hosted
              checkout architecture (currently operating in Sandbox / Test Mode mirroring SBP-regulated Safepay and
              PayFast Pakistan rails). Raw card numbers, CVVs, PINs, and OTP codes are strictly rejected by server APIs
              and are never logged, stored, or sent to Google Gemini.
            </li>
            <li>
              <strong className="text-[#F8F4E9]">Verified Webhooks &amp; Pricing Integrity:</strong> All promotional
              discounts, nightly rates, and totals are calculated server-side in integer minor units and reconciled via
              HMAC-SHA256 signed webhook events with idempotency keys.
            </li>
            <li>
              <strong className="text-[#F8F4E9]">Privacy-Safe QR Passes:</strong> Digital Reservation Card QR codes
              encode only an opaque HMAC-signed booking reference (`ELR-PASS:...`)—never guest emails, phone numbers,
              or payment credentials.
            </li>
          </ul>
        </section>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/terms" className="elaris-btn-outline text-sm">Terms &amp; Booking Policy</Link>
          <Link href="/" className="elaris-btn-gold text-sm">Back to Élaris Home</Link>
        </div>
      </div>
    </div>
  );
}
