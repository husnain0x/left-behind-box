import Link from "next/link";
import { ElarisBrandWordmark } from "@/components/elaris/brand-mark";

export function ElarisFooter() {
  return (
    <footer className="border-t border-[#D4AF37]/20 bg-[#080808] text-[#D8D1C3]">
      <div className="elaris-container py-16">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-4">
            <ElarisBrandWordmark href="/" />
            <p className="elaris-serif italic text-lg text-[#E8CF91]">Every Stay, Extraordinary.</p>
            <p className="text-sm leading-relaxed text-[#A89F8E] max-w-sm">
              An AI-powered luxury hospitality platform integrating deterministic suite reservations,
              intelligent concierge guidance, and Left-Behind Box guest-care recovery.
            </p>
            <p className="text-xs text-[#B99B67]">
              Academic demonstration platform — rooms, facilities, and demonstration stays are fictional fixtures.
            </p>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C9A96E]">Explore</h2>
            <ul className="space-y-2 text-sm">
              <li><Link href="/" className="hover:text-[#E8CF91] transition-colors">Home</Link></li>
              <li><Link href="/rooms" className="hover:text-[#E8CF91] transition-colors">Rooms &amp; Suites</Link></li>
              <li><Link href="/offers" className="hover:text-[#E8CF91] transition-colors">Exclusive Offers</Link></li>
              <li><Link href="/facilities" className="hover:text-[#E8CF91] transition-colors">Facilities</Link></li>
              <li><Link href="/reserve" className="hover:text-[#E8CF91] transition-colors">AI Reservation</Link></li>
              <li><Link href="/about" className="hover:text-[#E8CF91] transition-colors">About Élaris</Link></li>
            </ul>
          </div>

          <div className="lg:col-span-3 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C9A96E]">Guest Services</h2>
            <ul className="space-y-2 text-sm">
              <li><Link href="/guest/login" className="hover:text-[#E8CF91] transition-colors">Guest Sign In</Link></li>
              <li><Link href="/guest/register" className="hover:text-[#E8CF91] transition-colors">Create Guest Account</Link></li>
              <li><Link href="/guest/bookings" className="hover:text-[#E8CF91] transition-colors">My Bookings</Link></li>
              <li><Link href="/lost-and-found" className="hover:text-[#E8CF91] transition-colors">Left-Behind Box (Lost &amp; Found)</Link></li>
              <li><Link href="/report/status" className="hover:text-[#E8CF91] transition-colors">Check Lost-Item Status</Link></li>
            </ul>
          </div>

          <div className="lg:col-span-3 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C9A96E]">Policies &amp; Operations</h2>
            <ul className="space-y-2 text-sm">
              <li><Link href="/contact" className="hover:text-[#E8CF91] transition-colors">Concierge Contact</Link></li>
              <li><Link href="/privacy" className="hover:text-[#E8CF91] transition-colors">Privacy &amp; AI Policy</Link></li>
              <li><Link href="/terms" className="hover:text-[#E8CF91] transition-colors">Terms, Booking &amp; Accessibility</Link></li>
              <li className="pt-2 border-t border-white/10">
                <Link href="/login" className="text-[#C9A96E] hover:text-[#E8CF91] transition-colors">
                  Hotel Staff Portal (Left-Behind Box) →
                </Link>
              </li>
              <li>
                <Link href="/register" className="text-xs text-[#A89F8E] hover:text-[#E8CF91] transition-colors">
                  Evaluator Sandbox Workspace
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#A89F8E]">
          <p>© {new Date().getFullYear()} Élaris Hotels &amp; Left-Behind Box. Demonstration Platform.</p>
          <p>Human-verified hospitality · Privacy-first AI · Zero double-booking PostgreSQL engine</p>
        </div>
      </div>
    </footer>
  );
}
