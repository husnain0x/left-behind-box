import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms, Booking Policy & Accessibility",
  description:
    "Élaris Hotels demonstration booking terms, cancellation policy, guest-care guidelines, and WCAG 2.2 AA accessibility commitment.",
};

export default function TermsPage() {
  return (
    <div className="pb-24">
      <section className="border-b border-[#D4AF37]/20 bg-[#0A0A0A] py-14 sm:py-20">
        <div className="elaris-container max-w-3xl space-y-3">
          <p className="elaris-eyebrow">Policies &amp; Standards</p>
          <h1 className="elaris-serif text-4xl sm:text-5xl font-medium text-[#F8F4E9]">
            Terms, Booking Policy &amp; Accessibility
          </h1>
          <p className="text-sm text-[#A89F8E]">
            Clear operational terms for the Élaris Hotels &amp; Left-Behind Box platform.
          </p>
        </div>
      </section>

      <div className="elaris-container pt-12 max-w-4xl space-y-8 text-sm text-[#D8D1C3] leading-relaxed">
        <section className="elaris-card p-7 space-y-3">
          <h2 className="elaris-serif text-3xl text-[#F8F4E9]">1. Demonstration Booking &amp; Payment Policy</h2>
          <p>
            Élaris Hotels operates in <strong className="text-[#F8F4E9]">Demonstration / Pay at Property</strong> mode.
            Online reservations create genuine database-backed room holds protected against double booking, but no real
            payment cards are charged and no commercial rates are processed online.
          </p>
          <p>
            Standard check-in begins at 14:00 and checkout is by 11:00 in the configured hotel timezone (Asia/Karachi).
            Confirmed reservations may be modified or cancelled directly inside your Guest Portal prior to check-in.
          </p>
        </section>

        <section className="elaris-card p-7 space-y-3">
          <h2 className="elaris-serif text-3xl text-[#F8F4E9]">2. AI Concierge &amp; Human Oversight</h2>
          <p>
            The AI Reservation Concierge assists with natural-language preference matching against live database records.
            AI recommendations never create a booking automatically — explicit guest confirmation is always required,
            and PostgreSQL revalidates room availability atomically before confirmation.
          </p>
          <p>
            Within Left-Behind Box, AI similarity scores are estimated ranking aids only. Reservations alone do not prove
            occupancy or ownership; actual Front Desk check-in/checkout records and human staff verification govern every release.
          </p>
        </section>

        <section className="elaris-card p-7 space-y-3">
          <h2 className="elaris-serif text-3xl text-[#F8F4E9]">3. Accessibility Commitment (WCAG 2.2 AA)</h2>
          <p>
            Élaris Hotels is engineered for accessible keyboard navigation, visible high-contrast focus rings, semantic
            landmarks, labeled form controls, screen-reader status announcements, and full compliance with{" "}
            <code className="text-[#E8CF91]">prefers-reduced-motion</code>.
          </p>
          <p>
            Step-free accessible rooms (including Room 101, Suite 502, Suite 601, and Penthouse 901) can be filtered
            directly in both Direct Search and AI Concierge requests.
          </p>
        </section>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/privacy" className="elaris-btn-outline text-sm">Read Privacy &amp; AI Policy</Link>
          <Link href="/reserve" className="elaris-btn-gold text-sm">Return to Reservations</Link>
        </div>
      </div>
    </div>
  );
}
