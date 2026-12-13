import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  Compass,
  Dumbbell,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
  Waves,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Facilities & Experiences",
  description:
    "Explore Élaris Hotels fine dining, indoor obsidian thermal spa and heated pool, fitness atelier, executive lounge, and Left-Behind Box guest care.",
};

const FEATURED = [
  {
    title: "Lumière Fine Dining & Cellar",
    eyebrow: "Culinary",
    image: "/images/elaris/facility-dining.webp",
    icon: UtensilsCrossed,
    copy: "Set within obsidian marble walls illuminated by warm brass table lamps, Lumière celebrates seasonal tasting courses, artisanal breakfast service, and discreet private dining salons.",
    details: ["Chef's seasonal evening tasting menu", "24-hour bespoke in-suite dining", "Private dining salons by concierge reservation"],
  },
  {
    title: "Obsidian Thermal Spa & Infinity Pool",
    eyebrow: "Wellness Sanctuary",
    image: "/images/elaris/facility-spa-pool.webp",
    icon: Waves,
    copy: "A tranquil architectural sanctuary featuring a heated mirror-still indoor infinity pool, aromatic thermal steam suites, and private restorative treatment rooms.",
    details: ["Temperature-controlled indoor thermal pool", "Quiet acoustic sanctuary hours", "Private aromatherapy and hydrotherapy suites"],
  },
];

const SERVICES = [
  {
    icon: Dumbbell,
    title: "Fitness Atelier",
    copy: "Open 24 hours to resident guests with strength training, endurance stations, and personal recovery space.",
  },
  {
    icon: Briefcase,
    title: "Executive Business Salons",
    copy: "Acoustically insulated meeting rooms, high-speed fiber connectivity, and private executive lounge privileges for suite guests.",
  },
  {
    icon: Compass,
    title: "24-Hour Personal Concierge",
    copy: "Tailored arrival planning, accessible room coordination, and bespoke stay preferences synced to your guest profile.",
  },
  {
    icon: ShieldCheck,
    title: "Left-Behind Box Guest Care",
    copy: "Our integrated AI lost-and-found recovery service connects real checkout records with housekeeping custody logs for privacy-safe return.",
  },
];

export default function FacilitiesPage() {
  return (
    <div className="pb-24">
      <section className="border-b border-[#D4AF37]/20 bg-[#0A0A0A] py-16 sm:py-24">
        <div className="elaris-container space-y-4 max-w-3xl">
          <p className="elaris-eyebrow">Experiences &amp; Amenities</p>
          <h1 className="elaris-serif text-4xl sm:text-6xl font-medium text-[#F8F4E9]">
            Facilities &amp; Guest Services
          </h1>
          <p className="text-[#D8D1C3] text-sm sm:text-base leading-relaxed">
            Every space inside Élaris Hotels is designed for quiet restoration, effortless productivity, and attentive care.
          </p>
          <p className="text-xs text-[#8C734A]">
            Demonstration note: Facilities below illustrate the fictional Élaris Hotels hospitality concept and are not verified real-world commercial venues.
          </p>
        </div>
      </section>

      <section className="elaris-container pt-14 space-y-12">
        {FEATURED.map((item, i) => {
          const Icon = item.icon;
          return (
            <article key={item.title} className="elaris-card overflow-hidden grid lg:grid-cols-12">
              <div className={`relative lg:col-span-6 aspect-[16/10] lg:aspect-auto lg:min-h-[360px] ${i % 2 === 1 ? "lg:order-2" : ""}`}>
                <Image
                  src={item.image}
                  alt={item.title}
                  fill
                  priority={i === 0}
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
              </div>
              <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center space-y-4">
                <p className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#C9A96E]">
                  <Icon size={15} className="text-[#D4AF37]" />
                  {item.eyebrow}
                </p>
                <h2 className="elaris-serif text-3xl sm:text-4xl text-[#F8F4E9]">{item.title}</h2>
                <p className="text-sm text-[#D8D1C3] leading-relaxed">{item.copy}</p>
                <ul className="space-y-2 pt-2 text-xs text-[#A89F8E]">
                  {item.details.map((d) => (
                    <li key={d} className="flex items-center gap-2.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#D4AF37]" />
                      {d}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 pt-4">
          {SERVICES.map((svc) => {
            const Icon = svc.icon;
            return (
              <div key={svc.title} className="elaris-card p-6 space-y-3">
                <Icon size={22} className="text-[#D4AF37]" />
                <h3 className="elaris-serif text-2xl text-[#F8F4E9]">{svc.title}</h3>
                <p className="text-xs leading-relaxed text-[#A89F8E]">{svc.copy}</p>
              </div>
            );
          })}
        </div>

        <div className="elaris-card border-[#D4AF37]/30 p-8 sm:p-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <h2 className="elaris-serif text-3xl text-[#F8F4E9]">Plan Your Next Stay at Élaris</h2>
            <p className="text-sm text-[#A89F8E]">Search live availability directly or let our Gemini AI Concierge match your preferences.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/reserve?mode=ai" className="elaris-btn-gold">
              <Sparkles size={15} /> AI Reservation
            </Link>
            <Link href="/rooms" className="elaris-btn-outline">
              View Suites <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
