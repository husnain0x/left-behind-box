"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { checkGuestClaim, submitGuestClaim } from "@/app/claim-actions";
import { Button } from "@/components/ui/button";
import type { ClaimResult } from "@/lib/claims";
import { claimDate } from "@/lib/claim-outcome";
import { deadlineStatus } from "@/lib/custody";

export function ClaimForm() {
  const token = useRef("");
  const saving = useRef(false);
  const [result, setResult] = useState<ClaimResult>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    token.current = window.location.hash.slice(1);
    checkGuestClaim(token.current).then(
      (value) => { if (active) setResult(value); },
      () => { if (active) setResult({ state: "unavailable" }); },
    );
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const answer = new FormData(event.currentTarget).get("description");
    saving.current = true;
    setPending(true);
    setError("");
    try {
      const response = await submitGuestClaim(token.current, answer);
      if ("error" in response) setError(response.error);
      else setResult(response);
    } catch {
      setError("Your claim couldn’t be confirmed. Try again.");
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  if (!result) return <p className="fields" role="status">Checking your invitation…</p>;
  if (result.state === "submitted") return <div className="fields" role="status">
    <strong>{result.outcome?.decision === "approved" ? "Claim approved" : result.outcome?.decision === "declined" ? "Claim declined" : "Claim received"}</strong>
    {!result.outcome && <p>The hotel will review your description.</p>}
    {result.outcome?.decision === "declined" && <p>The item remains in the hotel’s custody. Contact the front desk if you have questions.</p>}
    {result.outcome?.decision === "approved" && <>
      {result.outcome.method === "shipment" ? <p><strong>Shipped</strong><br />{result.outcome.carrier} · {result.outcome.tracking}</p> :
        result.outcome.method === "pickup" ? <p><strong>Picked up</strong></p> : <>
          <p><strong>Pickup location</strong><br />{result.outcome.location}</p>
          <p className="item-description"><strong>Pickup instructions</strong><br />{result.outcome.instructions}</p>
          <p><strong>Pickup deadline</strong><br />{result.outcome.deadline && `${claimDate(result.outcome.deadline)} · ${deadlineStatus(result.outcome.deadline, result.outcome.asOf)}`}</p>
        </>}
    </>}
    <p className="claim-reference">Claim ID {result.id}</p>
  </div>;
  if (result.state === "expired") return <p className="fields" role="alert">This claim link has expired. Contact the hotel front desk to ask for a new invitation.</p>;
  if (result.state === "invalid") return <p className="fields" role="alert">This claim link is missing or invalid. Open the full link from your invitation email.</p>;
  if (result.state === "unavailable") return <p className="fields" role="alert">We couldn’t check the invitation. Refresh to try again.</p>;
  return (
    <form className="fields" method="post" onSubmit={submit}>
      <div className="field">
        <label htmlFor="claim-description">What did you leave behind? Describe any detail that would help us recognize it.</label>
        <textarea id="claim-description" name="description" rows={5} maxLength={2000} required />
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Submitting…" : "Submit claim"}</Button>
    </form>
  );
}
