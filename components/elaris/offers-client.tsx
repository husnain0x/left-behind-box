"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Calendar,
  Check,
  Copy,
  CreditCard,
  Info,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ELARIS_SPRINGS } from "@/lib/motion/springs";
import { formatMoney } from "@/lib/pricing/money";
import type { PromotionRecord } from "@/lib/promotions/engine";

type OfferCategory = "all" | "guest" | "stay" | "seasonal";

function matchesCategory(p: PromotionRecord, cat: OfferCategory): boolean {
  if (cat === "all") return true;
  if (cat === "guest") return p.campaignType === "welcome" || p.campaignType === "returning_guest";
  if (cat === "stay") return p.campaignType === "early_booking" || p.campaignType === "extended_stay" || p.campaignType === "weekend_escape" || p.campaignType === "book_today";
  return p.campaignType === "seasonal" || p.campaignType === "card_payment";
}

export function OffersClient({
  promotions,
  guestSignedIn,
}: {
  promotions: PromotionRecord[];
  guestSignedIn: boolean;
}) {
  const [category, setCategory] = useState<OfferCategory>("all");
  const [selected, setSelected] = useState<PromotionRecord | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const visible = promotions.filter((p) => matchesCategory(p, category));

  function copyCode(code: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast.success(`Offer code ${code} copied.`);
      setTimeout(() => setCopiedCode(null), 2000);
    }
  }

  return (
    <div className="space-y-8">
      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter offer categories">
          {[
            { id: "all" as const, label: `All Privileges (${promotions.length})` },
            { id: "guest" as const, label: "Welcome & Returning" },
            { id: "stay" as const, label: "Advance, Weekend & Multi-Night" },
            { id: "seasonal" as const, label: "Seasonal & Card Sandbox" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`min-h-[38px] rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                category === tab.id
                  ? "bg-[#D4AF37] text-[#0D0D0D]"
                  : "border border-white/15 bg-[#121211] text-[#D8D1C3] hover:border-[#D4AF37]/50 hover:text-[#E8CF91]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {!guestSignedIn && (
          <Link
            href="/guest/register?next=/offers"
            className="text-xs font-medium text-[#E8CF91] hover:text-[#D4AF37] inline-flex items-center gap-1.5"
          >
            <Sparkles size={13} /> New guest? Join to unlock WELCOME10 →
          </Link>
        )}
      </div>

      {/* Offer Cards Grid */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {visible.map((promo) => (
          <motion.article
            key={promo.id}
            whileHover={{ y: -4 }}
            transition={ELARIS_SPRINGS.card}
            className={`elaris-card elaris-card-hover p-6 flex flex-col justify-between space-y-5 ${
              promo.isFeatured ? "border-[#D4AF37]/50" : "border-[#D4AF37]/20"
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-2.5 py-1 text-[0.68rem] uppercase tracking-[0.14em] text-[#E8CF91]">
                  <Tag size={11} />
                  {promo.badgeLabel}
                </span>
                {promo.isDemonstration && (
                  <span className="text-[0.64rem] uppercase tracking-[0.14em] text-[#A89F8E]">Demo Offer</span>
                )}
              </div>

              <div>
                <h2 className="elaris-serif text-2xl sm:text-3xl text-[#F8F4E9]">{promo.name}</h2>
                <p className="text-xs sm:text-sm text-[#D8D1C3] mt-1.5 leading-relaxed">{promo.description}</p>
              </div>

              <div className="rounded bg-[#0B0B0A] border border-white/10 p-3 flex items-center justify-between gap-2">
                <div>
                  <span className="block text-[0.62rem] uppercase tracking-[0.18em] text-[#A89F8E]">Privilege Code</span>
                  <strong className="font-mono text-sm text-[#E8CF91] tracking-wider">{promo.code}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => copyCode(promo.code)}
                  className="inline-flex items-center gap-1.5 rounded border border-white/15 px-2.5 py-1.5 text-xs text-[#D8D1C3] hover:border-[#D4AF37] hover:text-[#E8CF91] transition-colors"
                >
                  {copiedCode === promo.code ? <Check size={13} className="text-[#5FB889]" /> : <Copy size={13} />}
                  <span>{copiedCode === promo.code ? "Copied" : "Copy"}</span>
                </button>
              </div>

              <ul className="space-y-1.5 text-xs text-[#A89F8E]">
                {promo.rules.minNights > 1 && (
                  <li className="flex items-center gap-2">
                    <Calendar size={13} className="text-[#D4AF37] shrink-0" />
                    Minimum stay: {promo.rules.minNights} nights
                  </li>
                )}
                {promo.rules.minAdvanceDays > 0 && (
                  <li className="flex items-center gap-2">
                    <Calendar size={13} className="text-[#D4AF37] shrink-0" />
                    Reserve at least {promo.rules.minAdvanceDays} days in advance
                  </li>
                )}
                {promo.rules.eligiblePaymentMethods.length > 0 && (
                  <li className="flex items-center gap-2">
                    <CreditCard size={13} className="text-[#D4AF37] shrink-0" />
                    Requires Verified Sandbox Card Checkout
                  </li>
                )}
                {promo.validUntil && (
                  <li className="flex items-center gap-2">
                    <Info size={13} className="text-[#D4AF37] shrink-0" />
                    Valid through {promo.validUntil.slice(0, 10)}
                  </li>
                )}
              </ul>
            </div>

            <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelected(promo)}
                className="text-xs text-[#C9A96E] hover:text-[#E8CF91] underline underline-offset-4"
              >
                Full Eligibility &amp; Terms
              </button>
              <Link
                href={`/reserve?promo=${encodeURIComponent(promo.code)}`}
                className="elaris-btn-gold text-xs py-2 px-3.5 min-h-[38px]"
              >
                Apply Offer <ArrowRight size={13} />
              </Link>
            </div>
          </motion.article>
        ))}
      </div>

      {/* Offer Details Modal */}
      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="offer-modal-title"
            onClick={() => setSelected(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={ELARIS_SPRINGS.modal}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg elaris-card border-[#D4AF37]/45 p-6 sm:p-7 space-y-5 max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[0.68rem] uppercase tracking-[0.2em] text-[#C9A96E]">{selected.badgeLabel}</span>
                  <h3 id="offer-modal-title" className="elaris-serif text-3xl text-[#F8F4E9] mt-0.5">
                    {selected.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close offer details"
                  className="inline-flex h-9 w-9 items-center justify-center rounded border border-white/15 text-[#A89F8E] hover:text-[#F8F4E9]"
                >
                  <X size={17} />
                </button>
              </div>

              <p className="text-sm text-[#D8D1C3] leading-relaxed">{selected.description}</p>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded bg-[#0B0B0A] border border-white/10 p-3">
                  <dt className="text-[#A89F8E]">Offer Code</dt>
                  <dd className="font-mono text-sm text-[#E8CF91] mt-0.5">{selected.code}</dd>
                </div>
                <div className="rounded bg-[#0B0B0A] border border-white/10 p-3">
                  <dt className="text-[#A89F8E]">Savings Value</dt>
                  <dd className="text-sm text-[#F8F4E9] font-medium mt-0.5">
                    {selected.discountType === "percentage"
                      ? `${selected.discountValue}% off room rate`
                      : `${formatMoney(selected.discountValue, selected.currency)} off`}
                  </dd>
                </div>
                <div className="rounded bg-[#0B0B0A] border border-white/10 p-3">
                  <dt className="text-[#A89F8E]">Maximum Savings Cap</dt>
                  <dd className="text-sm text-[#F8F4E9] mt-0.5">
                    {selected.maxDiscountMinor ? formatMoney(selected.maxDiscountMinor, selected.currency) : "Up to 50% cap"}
                  </dd>
                </div>
                <div className="rounded bg-[#0B0B0A] border border-white/10 p-3">
                  <dt className="text-[#A89F8E]">Valid Window</dt>
                  <dd className="text-sm text-[#F8F4E9] mt-0.5">
                    {selected.validFrom.slice(0, 10)} → {selected.validUntil ? selected.validUntil.slice(0, 10) : "Ongoing"}
                  </dd>
                </div>
              </dl>

              <div className="rounded border border-[#D4AF37]/25 bg-[#141310] p-4 space-y-1.5 text-xs text-[#D8D1C3]">
                <p className="font-semibold text-[#E8CF91]">Server-Validated Terms &amp; Eligibility</p>
                <p className="leading-relaxed text-[#A89F8E]">{selected.termsSummary}</p>
                <p className="text-[0.7rem] text-[#B99B67]">
                  Non-stackable · Max {selected.maxUsesPerGuest} use(s) per guest account · Validated server-side before checkout confirmation.
                </p>
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href={`/reserve?promo=${encodeURIComponent(selected.code)}`}
                  className="elaris-btn-gold flex-1 text-sm"
                >
                  Book With {selected.code} <ArrowRight size={15} />
                </Link>
                <button
                  type="button"
                  onClick={() => copyCode(selected.code)}
                  className="elaris-btn-outline text-sm"
                >
                  Copy Code
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
