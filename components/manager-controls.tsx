"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { decideCustody, setDefaultHold } from "@/app/manager-actions";
import { Button } from "@/components/ui/button";

export function DashboardRefresh({ asOf, transition }: { asOf: Date; transition: Date | null }) {
  const router = useRouter();
  useEffect(() => {
    const delay = transition ? Math.max(100, transition.getTime() - asOf.getTime() + 100) : 60000;
    const timer = window.setTimeout(() => router.refresh(), Math.min(delay, 60000));
    function refreshOnReturn() { if (document.visibilityState === "visible") router.refresh(); }
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [asOf, transition, router]);
  return null;
}

export function HoldDefault({ days }: { days: number }) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const result = await setDefaultHold(new FormData(event.currentTarget));
      if (result.error) setError(result.error);
      else setNotice("Default saved for newly logged items.");
    } catch { setError("The default could not be confirmed. Try again."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="form-panel fields dashboard-setting">
    <h2>Default hold</h2>
    <p className="field-hint">Changes apply to newly logged items.</p>
    <label className="field">Hold days<input key={days} name="days" type="number" min={1} max={365} required defaultValue={days} /></label>
    <Button type="submit" disabled={busy}>Save default</Button>
    {error && <p className="field-error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </form>;
}

export function CustodyDecision({ id }: { id: string }) {
  const [decision, setDecision] = useState<"extended" | "donated">();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!decision) return;
    form.set("decision", decision);
    setBusy(true);
    setError("");
    try {
      const result = await decideCustody(id, form);
      if (result.error) setError(result.error);
      else setDecision(undefined);
    } catch { setError("The decision could not be confirmed. Refresh before retrying."); }
    finally { setBusy(false); }
  }
  return decision ? <form onSubmit={save} className="review-confirm">
    <p><strong>{decision === "extended" ? "Extend hold for" : "Record donation for"} {id}</strong></p>
    {decision === "extended" && <label className="field">New hold deadline (hotel time)<input name="deadline" type="datetime-local" required /></label>}
    <label className="field">{decision === "extended" ? "Reason" : "Receiving organization"}<input name="details" required maxLength={300} /></label>
    {decision === "donated" && <label><input name="confirmed" type="checkbox" value={id} required /> Confirm {id} has left hotel custody</label>}
    <div className="review-buttons">
      <Button type="submit" disabled={busy}>{decision === "extended" ? "Confirm extension" : "Confirm donation"}</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={() => { setDecision(undefined); setError(""); }}>Cancel</Button>
    </div>
    {error && <p role="alert" className="field-error">{error}</p>}
  </form> : <div className="review-buttons">
    <Button type="button" variant="outline" onClick={() => setDecision("extended")}>Extend hold</Button>
    <Button type="button" onClick={() => setDecision("donated")}>Record donation</Button>
  </div>;
}
