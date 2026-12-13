import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BrainCircuit, Lock, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "About Élaris Hotels",
  description:
    "Discover the hospitality philosophy and engineered AI architecture behind Élaris Hotels and Left-Behind Box.",
};

export default function AboutPage() {
  return (
    <div className="pb-24">
      <section className="border-b border-[#D4AF37]/20 bg-[#0A0A0A] py-16 sm:py-24">
        <div className="elaris-container max-w-3xl space-y-4">
          <p className="elaris-eyebrow">Our Philosophy</p>
          <h1 className="elaris-serif text-4xl sm:text-6xl font-medium text-[#F8F4E9]">
            About Élaris Hotels
          </h1>
          <p className="elaris-serif italic text-2xl text-[#E8CF91]">Every Stay, Extraordinary.</p>
          <p className="text-sm sm:text-base text-[#D8D1C3] leading-relaxed">
            Élaris Hotels unites restrained architectural luxury with transparent, engineered software. From the moment
            a guest explores suites to check-in, checkout, and post-stay Left-Behind Box recovery, every workflow is
            grounded in authoritative PostgreSQL data and human oversight.
          </p>
        </div>
      </section>

      <section className="elaris-container pt-14 grid gap-6 md:grid-cols-3">
        {[
          {
            icon: BrainCircuit,
            title: "Dual Level 3 AI Engines",
            copy: "Google Gemini powers two distinct grounded pipelines: an AI Reservation Concierge for matching suite preferences against live availability, and Left-Behind Box semantic lost-item recovery.",
          },
          {
            icon: Lock,
            title: "Deterministic Data Integrity",
            copy: "PostgreSQL exclusion constraints prevent overlapping room reservations even under simultaneous booking traffic, while real check-in/checkout records feed guest-stay evidence.",
          },
          {
            icon: ShieldCheck,
            title: "Human-Verified Hospitality",
            copy: "AI assists with clarity and speed, never final authority. Guests explicitly confirm reservations, and trained Front Desk and Management teams verify every property handover.",
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="elaris-card p-7 space-y-3">
              <Icon size={22} className="text-[#D4AF37]" />
              <h2 className="elaris-serif text-2xl text-[#F8F4E9]">{item.title}</h2>
              <p className="text-sm text-[#A89F8E] leading-relaxed">{item.copy}</p>
            </div>
          );
        })}
      </section>

      <section className="elaris-container pt-12">
        <div className="elaris-card border-[#D4AF37]/25 p-8 sm:p-10 space-y-4">
          <h2 className="elaris-serif text-3xl text-[#F8F4E9]">Academic &amp; Demonstration Context</h2>
          <p className="text-sm text-[#D8D1C3] leading-relaxed max-w-3xl">
            Élaris Hotels is built as an integrated luxury hospitality expansion around the original{" "}
            <strong className="text-[#F8F4E9]">Left-Behind Box</strong> AI lost-and-found semester project. All room
            types, facilities, and demonstration guest profiles are fictional fixtures created for software engineering
            evaluation — no real-world commercial addresses, paid transactions, or unverified claims are represented.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link href="/rooms" className="elaris-btn-gold text-sm">
              Explore Suites <ArrowRight size={15} />
            </Link>
            <Link href="/lost-and-found" className="elaris-btn-outline text-sm">
              Left-Behind Box Guest Care
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
