import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  HelpCircle,
  Lock,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getStaff } from "@/lib/staff-session";
import { itemIdPattern } from "@/lib/claims";

export const metadata: Metadata = {
  title: "Left-Behind Box — AI-Assisted Hotel Lost & Found",
  description:
    "Match guests’ lost-item descriptions with housekeeping records using grounded semantic AI, privacy-safe clarification, and human-in-the-loop verification.",
};

export const dynamic = "force-dynamic";

export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string | string[]; item?: string }>;
}) {
  const { saved, item } = await searchParams;
  const staff = await getStaff();

  // Preserve legacy deep links (/?item=LF-0001 and /?saved=LF-0001).
  if (typeof item === "string" && itemIdPattern.test(item)) {
    redirect(staff ? `/items?item=${item}` : `/login?item=${item}`);
  }
  if (typeof saved === "string" && itemIdPattern.test(saved)) {
    redirect(staff ? `/items?saved=${saved}` : "/login");
  }

  return (
    <main className="shell page landing-page">
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="hero-pattern" aria-hidden="true"><span /><span /><span /></div>
        <div className="landing-hero-content">
          <p className="eyebrow hero-eyebrow"><span /> AI-Assisted Hotel Lost &amp; Found</p>
          <h1 id="landing-title">Reunite hotel guests with lost items—without guesswork.</h1>
          <p className="landing-lead">
            Left-Behind Box helps hotel front-desk and housekeeping teams match guests’ everyday descriptions
            with stored found-property records using grounded semantic AI, privacy-safe clarifying questions,
            and human-verified handover.
          </p>
          <div className="landing-ctas">
            {staff ? (
              <>
                <Button asChild variant="light" className="hero-action">
                  <Link href="/dashboard">Open Dashboard <ArrowRight aria-hidden="true" /></Link>
                </Button>
                <Button asChild variant="outline" className="hero-action landing-outline-light">
                  <Link href="/reports">Open Reports &amp; AI Matching</Link>
                </Button>
              </>
            ) : (
              <>
                <Button asChild variant="light" className="hero-action">
                  <Link href="/report">
                    <ClipboardList aria-hidden="true" />Report a lost item
                  </Link>
                </Button>
                <Button asChild variant="outline" className="hero-action landing-outline-light">
                  <Link href="/register">Create evaluator account</Link>
                </Button>
                <Link href="/login" className="landing-text-link">
                  Staff sign in <ArrowRight aria-hidden="true" size={16} />
                </Link>
              </>
            )}
          </div>
          <p className="landing-guest-shortcut">
            Already submitted a lost report?{" "}
            <Link href="/report/status">Check status or answer a hotel clarification question →</Link>
          </p>
        </div>

        <aside className="landing-example-card" aria-label="Semantic matching example">
          <p className="eyebrow example-eyebrow"><Sparkles aria-hidden="true" size={14} /> Grounded Semantic AI</p>
          <div className="example-block">
            <span className="example-label">Guest reports</span>
            <p>“A phone plug with blue tape near reception.”</p>
          </div>
          <div className="example-arrow" aria-hidden="true">↓ Semantic alignment across phrasing &amp; location</div>
          <div className="example-block example-match">
            <span className="example-label">Hotel register candidate</span>
            <p>“White USB-C charger with a blue strip, found in the lobby.”</p>
            <div className="example-chips">
              <span>phone plug ↔ USB-C charger</span>
              <span>blue tape ↔ blue strip</span>
              <span>reception ↔ lobby</span>
            </div>
          </div>
          <p className="example-footnote">
            AI explains matching &amp; conflicting traits. Authorized staff verify and approve every release.
          </p>
        </aside>
      </section>

      <section className="landing-section" aria-labelledby="problem-heading">
        <div className="section-heading">
          <p className="eyebrow muted-eyebrow">Why hotels need semantic matching</p>
          <h2 id="problem-heading">Built for the daily mismatch between how guests describe items and how staff log them</h2>
          <p>
            Housekeeping logs found property quickly during room turnovers, while guests report missing belongings
            days later in different words—or in English, Urdu, or Roman Urdu. Exact keyword search misses real matches
            and wastes front-desk time.
          </p>
        </div>

        <div className="landing-grid-3">
          <article className="feature-card">
            <span className="section-icon"><SearchCheck aria-hidden="true" size={20} /></span>
            <h3>1. Semantic candidate ranking</h3>
            <p>
              Combines semantic embeddings, multilingual vocabulary normalization, and structured language-model
              reasoning over the hotel’s own custody register—never inventing records or forcing weak matches.
            </p>
          </article>
          <article className="feature-card">
            <span className="section-icon"><HelpCircle aria-hidden="true" size={20} /></span>
            <h3>2. Ambiguity &amp; safe clarification</h3>
            <p>
              When two similar black phones match a vague report, the system flags ambiguity and asks a neutral
              question—such as describing a case mark—without revealing anything the hotel found.
            </p>
          </article>
          <article className="feature-card">
            <span className="section-icon"><UserCheck aria-hidden="true" size={20} /></span>
            <h3>3. Staff authority &amp; audit trail</h3>
            <p>
              Every AI suggestion is stored with model/prompt metadata and staff feedback. High-value and sensitive
              items enforce manager review, and phone pickups confirm live unlock—never storing PINs or passwords.
            </p>
          </article>
        </div>
      </section>

      <section className="landing-section" aria-labelledby="roles-heading">
        <div className="landing-split">
          <article className="form-panel landing-role-card">
            <div className="form-panel-header">
              <span className="section-icon"><ClipboardList aria-hidden="true" size={19} /></span>
              <h2 id="roles-heading">For hotel guests</h2>
            </div>
            <ul className="check-list">
              <li><CheckCircle2 aria-hidden="true" size={17} /> Report a missing item in under a minute with no account required.</li>
              <li><CheckCircle2 aria-hidden="true" size={17} /> Receive a private tracking link to reply if front-desk staff need one extra detail.</li>
              <li><CheckCircle2 aria-hidden="true" size={17} /> Private claim links expire after 24 hours and never expose hotel register records.</li>
            </ul>
            <div className="role-card-actions">
              <Button asChild><Link href="/report">Report a lost item</Link></Button>
              <Button asChild variant="outline"><Link href="/report/status">Check report status</Link></Button>
            </div>
          </article>

          <article className="form-panel landing-role-card">
            <div className="form-panel-header">
              <span className="section-icon"><ShieldCheck aria-hidden="true" size={19} /></span>
              <h2>For hotel staff &amp; evaluators</h2>
            </div>
            <ul className="check-list">
              <li><CheckCircle2 aria-hidden="true" size={17} /> Log found items with private photos, release flags, storage shelves, and QR labels.</li>
              <li><CheckCircle2 aria-hidden="true" size={17} /> Run explainable AI semantic matching, inspect ambiguity re-evaluations, and track custody holds.</li>
              <li><CheckCircle2 aria-hidden="true" size={17} /> Self-registration creates an isolated evaluator workspace pre-loaded with fictional hotel fixtures—keeping private hotel records strictly protected.</li>
            </ul>
            <div className="role-card-actions">
              <Button asChild><Link href="/register">Create evaluator account</Link></Button>
              <Button asChild variant="outline"><Link href="/login">Staff sign in</Link></Button>
            </div>
          </article>
        </div>
      </section>

      <section className="trust-strip" aria-label="Privacy and human verification guarantees">
        <span className="section-icon"><Lock aria-hidden="true" size={19} /></span>
        <div>
          <h3>Privacy-first lost property handling</h3>
          <p>
            Public guests cannot browse found items or photos. PINs, passwords, card numbers, and passport numbers
            are actively rejected by server validation. Read our <Link href="/privacy">Privacy &amp; AI policy</Link>.
          </p>
        </div>
      </section>
    </main>
  );
}
