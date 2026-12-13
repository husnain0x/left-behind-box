import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BrainCircuit, CheckCircle2, ClipboardList, Lock, SearchCheck, ShieldCheck } from "lucide-react";
import { getGuest } from "@/lib/guest-session";

export const metadata: Metadata = {
  title: "Lost & Found — Left-Behind Box",
  description:
    "Your Belongings. Our Responsibility. Report forgotten items at Élaris Hotels with privacy-safe Level 3 semantic AI matching and human-verified handover.",
};

export const dynamic = "force-dynamic";

export default async function LostAndFoundGatewayPage() {
  const guest = await getGuest();

  return (
    <div className="pb-24">
      <section className="border-b border-[#D4AF37]/20 bg-[#0A0A0A] py-16 sm:py-24">
        <div className="elaris-container max-w-3xl space-y-4">
          <p className="elaris-eyebrow">Élaris Guest Care · Left-Behind Box</p>
          <h1 className="elaris-serif text-4xl sm:text-6xl font-medium text-[#F8F4E9]">
            Your Belongings. <span className="italic text-[#E8CF91]">Our Responsibility.</span>
          </h1>
          <p className="text-sm sm:text-base text-[#D8D1C3] leading-relaxed">
            Left-Behind Box is Élaris Hotels’ AI-assisted lost-and-found service. Describe a forgotten item in everyday
            English, Urdu, or Roman Urdu — our grounded semantic engine assists authorized Front Desk staff while
            keeping the found-property register strictly private.
          </p>
          <div className="pt-4 flex flex-wrap gap-3.5">
            {guest ? (
              <Link href="/guest/lost-and-found" className="elaris-btn-gold">
                <ClipboardList size={16} />
                Report via My Guest Portal <ArrowRight size={15} />
              </Link>
            ) : (
              <Link href="/report" className="elaris-btn-gold">
                <ClipboardList size={16} />
                Report a Forgotten Item <ArrowRight size={15} />
              </Link>
            )}
            <Link href="/report/status" className="elaris-btn-outline">
              <SearchCheck size={16} />
              Check Existing Report Status
            </Link>
          </div>
        </div>
      </section>

      <section className="elaris-container pt-14 grid gap-6 md:grid-cols-3">
        {[
          {
            icon: BrainCircuit,
            title: "Semantic AI Matching",
            copy: "Even when you describe a 'phone plug with blue tape near reception' while housekeeping logged a 'white USB-C charger with blue strip in Lobby', our Gemini embeddings surface the match for staff.",
          },
          {
            icon: Lock,
            title: "Zero Public Inventory Leaks",
            copy: "Found items are never browsable publicly. When two items look similar (such as two black phones), the AI asks a neutral clarifying question without disclosing hidden details.",
          },
          {
            icon: ShieldCheck,
            title: "Human & Manager Authority",
            copy: "Verified check-in/checkout stay records support evidence review, but Front Desk and Managers always make the final decision. Passports and high-value releases require in-person verification.",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.title} className="elaris-card p-7 space-y-3">
              <Icon size={22} className="text-[#D4AF37]" />
              <h2 className="elaris-serif text-2xl text-[#F8F4E9]">{card.title}</h2>
              <p className="text-sm text-[#A89F8E] leading-relaxed">{card.copy}</p>
            </div>
          );
        })}
      </section>

      <section className="elaris-container pt-12">
        <div className="elaris-card border-[#D4AF37]/25 p-7 sm:p-9 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#5FB889]">
              <CheckCircle2 size={14} /> Privacy Reminder
            </p>
            <h2 className="elaris-serif text-2xl sm:text-3xl text-[#F8F4E9]">
              Never Enter Passwords, Device PINs, or Passport Numbers
            </h2>
            <p className="text-sm text-[#A89F8E]">
              Our forms automatically block sensitive credentials. For phones or laptops, Front Desk verifies ownership by asking you to unlock your own device in person at pickup.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link href="/report" className="elaris-btn-gold text-sm">
              Public Lost-Item Form
            </Link>
            {!guest && (
              <Link href="/guest/login?next=/guest/lost-and-found" className="elaris-btn-outline text-sm">
                Sign In to Link Stay
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
