"use client";

import { startTransition, useActionState, useState } from "react";
import { matchLostReport, submitLostReport } from "@/app/report-actions";
import { categories } from "@/lib/register";
import { privateDetailsHint, requiresSecureStorage } from "@/lib/item-safety";
import { Button } from "@/components/ui/button";

type ReportResult = { saved?: boolean; error?: string };

export function PublicReportForm() {
  const [category, setCategory] = useState("");
  const [result, submit, pending] = useActionState<ReportResult, FormData>(async (_previous, form) => {
    // Reuse this ID when a response is lost or the form is submitted again.
    const key = "left-behind-report-submission";
    const id = sessionStorage.getItem(key) ?? crypto.randomUUID();
    sessionStorage.setItem(key, id);
    form.set("submission", id);
    const response = await submitLostReport(form);
    if (response.saved) sessionStorage.removeItem(key);
    return response;
  }, {});
  if (result.saved) return <p role="status">Report received. The hotel will contact you if staff find a possible match.</p>;
  return <form className="fields" onSubmit={event => {
    // React resets uncontrolled inputs after an action. Keep entries until the server confirms a save.
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => submit(data));
  }}>
    <label className="field">Your name<input name="name" autoComplete="name" required maxLength={120} /></label>
    <label className="field">Email address<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
    <label className="field">Category<select name="category" required value={category} onChange={event => setCategory(event.target.value)}>
      <option value="">Choose a category</option>
      {categories.map(value => <option key={value}>{value}</option>)}
    </select></label>
    <label className="field">Date lost<input name="lostOn" type="date" required /></label>
    <label className="field">Where you last saw it<input name="location" required maxLength={120} /></label>
    {!requiresSecureStorage(category) && <label className="field">{category === "Wallet" ? "Exterior description only" : "Brief description"}
      <textarea name="description" maxLength={1000} rows={4} required />
    </label>}
    <p className="field-hint">{privateDetailsHint}</p>
    {result.error && <p className="field-error" role="alert">{result.error}</p>}
    <Button disabled={pending}>{pending ? "Submitting…" : "Submit report"}</Button>
  </form>;
}

export function MatchReportForm({ reportId, items }: { reportId: string; items: { id: string; label: string }[] }) {
  const [result, match, pending] = useActionState<ReportResult, FormData>(async (_previous, form) => matchLostReport(form), {});
  return <form action={match} className="fields">
    <input type="hidden" name="report" value={reportId} />
    <label className="field">Found item<select name="item" required defaultValue="">
      <option value="">Choose a found item</option>
      {items.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}
    </select></label>
    {result.error && <p className="field-error" role="alert">{result.error}</p>}
    <Button variant="outline" disabled={pending || !items.length}>Match report</Button>
  </form>;
}
