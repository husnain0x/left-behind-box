import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

export const metadata: Metadata = { title: "Privacy & AI policy" };

export default function PrivacyPage() {
  return (
    <main className="shell page">
      <Link href="/" className="back-link">
        <ArrowLeft aria-hidden="true" size={17} />
        Back to overview
      </Link>
      <div className="form-intro">
        <h1>Privacy &amp; AI policy</h1>
        <p>How Left-Behind Box collects, protects, and processes lost-property information.</p>
      </div>

      <div className="privacy-grid">
        <section className="form-panel fields">
          <h2>1. Information we collect</h2>
          <p>
            <strong>Guests reporting lost items:</strong> Name, email address, item category, date lost,
            approximate location, and item description (plus any voluntary clarification replies).
          </p>
          <p>
            <strong>Hotel staff &amp; evaluator accounts:</strong> Display name, email address, hashed password
            (using scrypt via Better Auth), role, language preference, and found-item register entries.
          </p>
        </section>

        <section className="form-panel fields">
          <h2>2. What we never collect or store</h2>
          <p>
            Server validation actively rejects device PINs, passwords, passcodes, CVV codes, bank card numbers,
            and passport/document numbers across reports, clarifications, claims, and staff notes.
          </p>
          <p>
            Photo uploads are automatically disabled for passports, bank cards, and wallets. For phones and laptops,
            staff confirm live unlock at pickup using a boolean checkbox only—never recording credentials.
          </p>
        </section>

        <section className="form-panel fields">
          <h2>3. How AI matching uses your data</h2>
          <p>
            When authorized staff trigger AI semantic matching, only sanitized item attributes (category, description,
            location, date, brand/color/material) and eligible hotel found-item records from the same workspace are
            sent to the configured AI provider from our Node.js server.
          </p>
          <p>
            Guest email addresses, internal shelf locations, claim tokens, and private photos are never included in AI
            prompts. AI clarifying questions are verified by a deterministic privacy guardrail so hidden hotel found-item
            details are never leaked to guests.
          </p>
        </section>

        <section className="form-panel fields">
          <h2>4. Access control, storage &amp; retention</h2>
          <p>
            <Lock aria-hidden="true" size={15} className="inline-icon" /> Private item photos are stored in a private
            Vercel Blob store and delivered only through session-checked server routes with caching disabled.
          </p>
          <p>
            Public self-registered evaluator accounts operate in isolated personal workspaces and cannot view or
            modify live hotel register records or another user’s data. Records with active claim or handover audit
            trails use controlled archiving rather than destructive deletion to preserve custody accountability.
          </p>
        </section>
      </div>
    </main>
  );
}
