import type { Metadata } from "next";
import Link from "next/link";
import { Clock, Compass, ShieldCheck } from "lucide-react";
import { ContactForm } from "@/components/elaris/contact-form";

export const metadata: Metadata = {
  title: "Contact Concierge",
  description: "Reach Élaris Hotels demonstration concierge or access Left-Behind Box lost-and-found support.",
};

export default function ContactPage() {
  return (
    <div className="pb-24">
      <section className="border-b border-[#D4AF37]/20 bg-[#0A0A0A] py-16 sm:py-24">
        <div className="elaris-container max-w-3xl space-y-4">
          <p className="elaris-eyebrow">Concierge Desk</p>
          <h1 className="elaris-serif text-4xl sm:text-6xl font-medium text-[#F8F4E9]">
            Contact Élaris
          </h1>
          <p className="text-sm sm:text-base text-[#D8D1C3] leading-relaxed">
            Questions about suite configurations, accessibility accommodations, or forgotten belongings? Send a message
            to our demonstration concierge desk.
          </p>
        </div>
      </section>

      <section className="elaris-container pt-14 grid gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7">
          <ContactForm />
        </div>
        <div className="lg:col-span-5 space-y-5">
          <div className="elaris-card p-6 space-y-3">
            <Clock size={20} className="text-[#D4AF37]" />
            <h2 className="elaris-serif text-2xl text-[#F8F4E9]">Check-In &amp; Checkout Hours</h2>
            <p className="text-sm text-[#A89F8E]">Standard check-in from 14:00 · Checkout by 11:00 (Hotel local time: Asia/Karachi).</p>
          </div>
          <div className="elaris-card p-6 space-y-3">
            <ShieldCheck size={20} className="text-[#D4AF37]" />
            <h2 className="elaris-serif text-2xl text-[#F8F4E9]">Forgotten Belongings</h2>
            <p className="text-sm text-[#A89F8E]">
              For faster AI-assisted recovery after checkout, submit a structured report directly through Left-Behind Box.
            </p>
            <Link href="/lost-and-found" className="inline-block text-xs uppercase tracking-[0.18em] text-[#E8CF91] hover:text-[#D4AF37]">
              Open Left-Behind Box →
            </Link>
          </div>
          <div className="elaris-card p-6 space-y-2 border-white/10">
            <Compass size={20} className="text-[#D4AF37]" />
            <h2 className="elaris-serif text-2xl text-[#F8F4E9]">Demonstration Notice</h2>
            <p className="text-xs text-[#8C734A] leading-relaxed">
              Élaris Hotels is an academic demonstration platform. No commercial street address, phone line, or social
              media account is published until genuine hotel operations are connected.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
