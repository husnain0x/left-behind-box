import type { Metadata } from "next";
import { OffersClient } from "@/components/elaris/offers-client";
import { getGuest } from "@/lib/guest-session";
import { listActivePromotions } from "@/lib/promotions/engine";

export const metadata: Metadata = {
  title: "Exclusive Offers & Privileges — Élaris Hotels",
  description:
    "Explore Élaris Hotels demonstration stay offers including Welcome Privilege, Advance Sanctuary savings, Extended Stay Collection, and Weekend Escape benefits.",
};

export const dynamic = "force-dynamic";

export default async function OffersPage() {
  const [promotions, guest] = await Promise.all([
    listActivePromotions().catch(() => []),
    getGuest(),
  ]);

  return (
    <div className="pb-24">
      <section className="border-b border-[#D4AF37]/20 bg-[#0A0A0A] py-12 sm:py-16">
        <div className="elaris-container space-y-3">
          <p className="elaris-eyebrow">Élaris Privileges · Demonstration Campaigns</p>
          <h1 className="elaris-serif elaris-heading-section text-[#F8F4E9] font-medium">
            Exclusive Stay Offers
          </h1>
          <p className="text-sm sm:text-base text-[#A89F8E] max-w-2xl leading-relaxed">
            Every promotional campaign below is stored in PostgreSQL and verified server-side against stay dates,
            eligibility rules, usage limits, and payment method requirements. All rates and discounts are clearly
            labeled demonstration proposals until commercial pricing is approved.
          </p>
        </div>
      </section>

      <div className="elaris-container pt-10">
        <OffersClient promotions={promotions} guestSignedIn={Boolean(guest)} />
      </div>
    </div>
  );
}
