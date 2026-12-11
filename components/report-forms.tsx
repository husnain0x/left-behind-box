"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useState } from "react";
import { Check, CircleCheck, Copy, Plus } from "lucide-react";
import { createStaffLostReport, matchLostReport, submitLostReport } from "@/app/report-actions";
import { categories } from "@/lib/register";
import { privateDetailsHint, requiresSecureStorage } from "@/lib/item-safety";
import { Button } from "@/components/ui/button";

type ReportResult = { saved?: boolean; trackingToken?: string; reportId?: string; error?: string };

export function PublicReportForm() {
  const [category, setCategory] = useState("");
  const [copied, setCopied] = useState(false);
  const [result, submit, pending] = useActionState<ReportResult, FormData>(async (_previous, form) => {
    const key = "left-behind-report-submission";
    const id = sessionStorage.getItem(key) ?? crypto.randomUUID();
    sessionStorage.setItem(key, id);
    form.set("submission", id);
    const response = await submitLostReport(form);
    if (response.saved) sessionStorage.removeItem(key);
    return response;
  }, {});

  if (result.saved) {
    const statusPath = result.trackingToken ? `/report/status#${result.trackingToken}` : "/report/status";
    return (
      <div className="fields" role="status">
        <div className="stay-form-success">
          <CircleCheck aria-hidden="true" size={20} />
          <p>
            <strong>Report received.</strong> The hotel will contact you if staff find a possible match.
          </p>
        </div>
        <p className="field-hint">
          For your privacy and security, this confirmation does not indicate whether an item has been found.
        </p>
        {result.trackingToken && (
          <div className="tracking-token-box">
            <p><strong>Save your private status &amp; clarification link</strong></p>
            <p className="field-hint">
              If hotel staff need one more detail to narrow a match, you can answer safely through this private link:
            </p>
            <code className="token-code">{result.trackingToken}</code>
            <div className="review-buttons">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const full = `${window.location.origin}${statusPath}`;
                  void navigator.clipboard?.writeText(full).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2500);
                  });
                }}
              >
                {copied ? <Check aria-hidden="true" size={15} /> : <Copy aria-hidden="true" size={15} />}
                {copied ? "Link copied" : "Copy private link"}
              </Button>
              <Button asChild>
                <Link href={statusPath}>Open report status</Link>
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const secure = requiresSecureStorage(category);
  return (
    <form
      className="fields"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => submit(data));
      }}
    >
      <label className="field">
        Your name
        <input name="name" autoComplete="name" required maxLength={120} />
      </label>
      <label className="field">
        Email address
        <input name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <label className="field">
        Category
        <select name="category" required value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">Choose a category</option>
          {categories.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Date lost
        <input name="lostOn" type="date" required />
      </label>
      <label className="field">
        Where you last saw it
        <input name="location" required maxLength={120} placeholder="e.g. Near reception, Room 204, Dining lounge" />
      </label>
      {!secure && (
        <>
          <label className="field">
            {category === "Wallet" ? "Exterior description only" : "Describe your lost item"}
            <textarea
              name="description"
              maxLength={1000}
              rows={4}
              required
              placeholder="Describe the item in your own words (English, Urdu, or Roman Urdu). e.g. A phone plug with blue tape near reception."
            />
          </label>
          <details className="optional-attrs">
            <summary>Optional details (color, brand, distinguishing mark)</summary>
            <div className="optional-attrs-grid">
              <label className="field">Color<input name="color" maxLength={60} placeholder="e.g. Black, White" /></label>
              <label className="field">Brand / Model<input name="brand" maxLength={80} placeholder="e.g. Apple, Anker" /></label>
            </div>
            <label className="field">
              Distinguishing mark
              <input name="distinguishingFeatures" maxLength={400} placeholder="e.g. Sticker on case, scratch on corner" />
            </label>
          </details>
        </>
      )}
      <p className="field-hint">{privateDetailsHint}</p>
      {result.error && (
        <p className="field-error" role="alert">
          {result.error}
        </p>
      )}
      <Button disabled={pending}>{pending ? "Submitting…" : "Submit report"}</Button>
    </form>
  );
}

export function StaffReportCreator() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("Electronics");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setNotice(undefined);
    try {
      const response = await createStaffLostReport(new FormData(form));
      if (response.error) {
        setNotice({ text: response.error, error: true });
      } else {
        form.reset();
        setOpen(false);
        setNotice({ text: "Lost-item report logged. Run AI matching below." });
        router.refresh();
      }
    } catch {
      setNotice({ text: "Could not save the report. Try again.", error: true });
    } finally {
      setBusy(false);
    }
  }

  const secure = requiresSecureStorage(category);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="staff-report-creator">
      <div className="creator-bar">
        <Button type="button" onClick={() => setOpen((v) => !v)}>
          <Plus aria-hidden="true" size={16} />
          {open ? "Close report form" : "Log a guest lost report"}
        </Button>
        {notice && (
          <p className={notice.error ? "field-error" : "legacy-status"} role={notice.error ? "alert" : "status"}>
            {notice.text}
          </p>
        )}
      </div>

      {open && (
        <form className="form-panel fields creator-form" onSubmit={handleSubmit}>
          <h2>Record lost-item report in your workspace</h2>
          <p className="field-hint">
            Use this for walk-in/phone guest reports or to test AI semantic matching with your own wording (English, Urdu, or Roman Urdu).
          </p>
          <div className="optional-attrs-grid">
            <label className="field">
              Guest name
              <input name="name" required maxLength={120} placeholder="e.g. Bilal Tariq" />
            </label>
            <label className="field">
              Guest email
              <input name="email" type="email" required maxLength={254} placeholder="guest@example.com" />
            </label>
            <label className="field">
              Category
              <select name="category" value={category} onChange={(e) => setCategory(e.target.value)} required>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Date lost
              <input name="lostOn" type="date" defaultValue={today} required />
            </label>
          </div>
          <label className="field">
            Last seen location
            <input name="location" required maxLength={120} placeholder="e.g. Near reception, Room 204" />
          </label>
          {!secure && (
            <>
              <label className="field">
                Description
                <textarea
                  name="description"
                  rows={3}
                  maxLength={1000}
                  required
                  placeholder="e.g. Mera kaala mobile phone reception ke paas reh gaya tha / A phone plug with blue tape near reception"
                />
              </label>
              <div className="optional-attrs-grid">
                <label className="field">Color (optional)<input name="color" maxLength={60} /></label>
                <label className="field">Brand (optional)<input name="brand" maxLength={80} /></label>
              </div>
            </>
          )}
          <p className="field-hint">{privateDetailsHint}</p>
          <div className="form-actions">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save report"}</Button>
          </div>
        </form>
      )}
    </div>
  );
}

export function MatchReportForm({ reportId, items }: { reportId: string; items: { id: string; label: string }[] }) {
  const router = useRouter();
  const [result, match, pending] = useActionState<ReportResult, FormData>(async (_previous, form) => {
    const res = await matchLostReport(form);
    if ("saved" in res && res.saved) router.refresh();
    return res;
  }, {});
  return (
    <form action={match} className="manual-match-form">
      <input type="hidden" name="report" value={reportId} />
      <label className="field">
        Manual match fallback
        <select name="item" required defaultValue="">
          <option value="">Choose a found item manually</option>
          {items.map((item) => (
            <option value={item.id} key={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      {result.error && (
        <p className="field-error" role="alert">
          {result.error}
        </p>
      )}
      <Button variant="outline" disabled={pending || !items.length}>
        {pending ? "Linking…" : "Match manually"}
      </Button>
    </form>
  );
}
