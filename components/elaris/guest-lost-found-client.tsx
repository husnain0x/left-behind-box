"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { categories } from "@/lib/register";

interface GuestLostReport {
  id: string;
  category: string;
  lostOn: string;
  location: string;
  description: string;
  clarificationStatus: string;
  statusLabel: string;
  submittedAt: string;
  openQuestion: string | null;
  openClarificationId: string | null;
}

interface VerifiedStayOption {
  id: string;
  roomLabel: string;
  checkIn: string;
  checkout: string;
}

export function GuestLostFoundClient({
  initialReports,
  verifiedStays,
  todayIso,
}: {
  initialReports: GuestLostReport[];
  verifiedStays: VerifiedStayOption[];
  todayIso: string;
}) {
  const [reports, setReports] = useState(initialReports);
  const [category, setCategory] = useState<string>(categories[0]);
  const [lostOn, setLostOn] = useState(todayIso);
  const [location, setLocation] = useState("");
  const [stayId, setStayId] = useState(verifiedStays[0]?.id ?? "");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("");
  const [brand, setBrand] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lastStatusPath, setLastStatusPath] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [answeringId, setAnsweringId] = useState<string | null>(null);

  async function refreshReports() {
    const res = await fetch("/api/guest/lost-reports");
    if (res.ok) {
      const data = (await res.json()) as { reports: GuestLostReport[] };
      setReports(data.reports);
    }
  }

  async function handleSubmitReport(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setLastStatusPath("");
    try {
      const res = await fetch("/api/guest/lost-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          lostOn,
          location,
          description,
          color: color.trim() || null,
          brand: brand.trim() || null,
          stayId: stayId || null,
        }),
      });
      const data = (await res.json()) as { error?: string; statusPath?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Unable to submit lost-item report.");
        return;
      }
      toast.success("Lost-item report logged with Élaris Left-Behind Box.");
      if (data.statusPath) setLastStatusPath(data.statusPath);
      setDescription("");
      setLocation("");
      setColor("");
      setBrand("");
      await refreshReports();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReply(clarificationId: string) {
    const answer = (answers[clarificationId] ?? "").trim();
    if (answer.length < 3) {
      toast.error("Please enter a helpful description (at least 3 characters).");
      return;
    }
    setAnsweringId(clarificationId);
    try {
      const res = await fetch("/api/guest/lost-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clarificationId, answer }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Could not submit reply.");
        return;
      }
      toast.success(data.message ?? "Clarification submitted for AI re-evaluation.");
      await refreshReports();
    } finally {
      setAnsweringId(null);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-12 items-start">
      <form onSubmit={handleSubmitReport} className="lg:col-span-6 elaris-card border-[#D4AF37]/30 p-6 sm:p-7 space-y-4">
        <div className="space-y-1">
          <p className="elaris-eyebrow">Left-Behind Box</p>
          <h2 className="elaris-serif text-3xl text-[#F8F4E9]">Report a Forgotten Item</h2>
          <p className="text-xs text-[#A89F8E]">
            Describe your item in English, Urdu, or Roman Urdu. Never enter device PINs, passwords, or passport numbers.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="glf-cat" className="block text-xs text-[#C9A96E] mb-1">Category</label>
            <select id="glf-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="elaris-select text-sm">
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="glf-date" className="block text-xs text-[#C9A96E] mb-1">Date Lost</label>
            <input id="glf-date" type="date" value={lostOn} max={todayIso} onChange={(e) => setLostOn(e.target.value)} required className="elaris-input text-sm" />
          </div>
        </div>

        {verifiedStays.length > 0 && (
          <div>
            <label htmlFor="glf-stay" className="block text-xs text-[#C9A96E] mb-1">Link Verified Stay (Optional)</label>
            <select id="glf-stay" value={stayId} onChange={(e) => setStayId(e.target.value)} className="elaris-select text-sm">
              <option value="">Not linked to a specific stay</option>
              {verifiedStays.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.roomLabel} ({s.checkIn} → {s.checkout})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="glf-loc" className="block text-xs text-[#C9A96E] mb-1">Where was it last seen?</label>
          <input id="glf-loc" value={location} onChange={(e) => setLocation(e.target.value)} required placeholder="e.g. Near reception, Room 801, Lumière restaurant" className="elaris-input text-sm" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="glf-color" className="block text-xs text-[#C9A96E] mb-1">Color (Optional)</label>
            <input id="glf-color" value={color} onChange={(e) => setColor(e.target.value)} placeholder="e.g. Black, Silver, Brown" className="elaris-input text-sm" />
          </div>
          <div>
            <label htmlFor="glf-brand" className="block text-xs text-[#C9A96E] mb-1">Brand (Optional)</label>
            <input id="glf-brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. Anker, Apple, Seiko" className="elaris-input text-sm" />
          </div>
        </div>

        <div>
          <label htmlFor="glf-desc" className="block text-xs text-[#C9A96E] mb-1">Item Description</label>
          <textarea
            id="glf-desc"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            placeholder="Describe exterior appearance, markings, tape, case, or pouch (no PINs or document numbers)."
            className="elaris-textarea text-sm"
          />
        </div>

        {lastStatusPath && (
          <div className="rounded border border-[#5FB889]/40 bg-[#5FB889]/10 p-3 text-xs text-[#5FB889] space-y-1">
            <p className="flex items-center gap-1.5 font-medium"><CheckCircle2 size={14} /> Report submitted securely.</p>
            <Link href={lastStatusPath} className="underline text-[#E8CF91]">Open private status link →</Link>
          </div>
        )}

        <button type="submit" disabled={submitting} className="elaris-btn-gold w-full text-sm">
          {submitting ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          <span>{submitting ? "Submitting Report…" : "Submit Lost-Item Report"}</span>
        </button>
      </form>

      <div className="lg:col-span-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="elaris-serif text-3xl text-[#F8F4E9]">My Recovery Reports ({reports.length})</h2>
          <Link href="/report/status" className="text-xs text-[#C9A96E] hover:text-[#E8CF91]">Check by Token →</Link>
        </div>

        {reports.length === 0 ? (
          <div className="elaris-card p-8 text-center space-y-2">
            <ShieldCheck size={26} className="text-[#D4AF37] mx-auto" />
            <p className="text-sm text-[#D8D1C3]">You have no open or past lost-item reports.</p>
            <p className="text-xs text-[#A89F8E]">Any report submitted here connects directly to Élaris Front Desk and Left-Behind Box AI matching.</p>
          </div>
        ) : (
          reports.map((rep) => (
            <article key={rep.id} className="elaris-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm text-[#F8F4E9]">{rep.category} · Lost {rep.lostOn}</strong>
                <span className="rounded border border-[#D4AF37]/35 bg-[#D4AF37]/10 px-2.5 py-0.5 text-[0.7rem] text-[#E8CF91]">
                  {rep.statusLabel}
                </span>
              </div>
              <p className="text-xs text-[#C9A96E]">Location: {rep.location}</p>
              <p className="text-sm text-[#D8D1C3]">{rep.description}</p>

              {rep.openQuestion && rep.openClarificationId && (
                <div className="rounded border border-[#D4AF37]/45 bg-[#151410] p-4 space-y-3">
                  <p className="text-[0.7rem] uppercase tracking-[0.16em] text-[#E8CF91]">Front Desk Verification Question</p>
                  <p className="text-sm text-[#F8F4E9]">{rep.openQuestion}</p>
                  <textarea
                    rows={2}
                    value={answers[rep.openClarificationId] ?? ""}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [rep.openClarificationId!]: e.target.value }))}
                    placeholder="Provide your distinguishing detail (no PINs or passwords)…"
                    className="elaris-textarea text-xs"
                  />
                  <button
                    type="button"
                    disabled={answeringId === rep.openClarificationId}
                    onClick={() => handleReply(rep.openClarificationId!)}
                    className="elaris-btn-gold text-xs min-h-[38px]"
                  >
                    {answeringId === rep.openClarificationId ? "Submitting…" : "Send Verification Reply"}
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
