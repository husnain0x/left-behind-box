"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { checkGuestClaim, submitGuestClaim } from "@/app/claim-actions";
import { Button } from "@/components/ui/button";
import type { ClaimResult } from "@/lib/claims";
import { claimDate } from "@/lib/claim-outcome";
import { deadlineStatus } from "@/lib/custody";
import { privateDetailsHint } from "@/lib/item-safety";

export function ClaimForm() {
  const token = useRef("");
  const saving = useRef(false);
  const [result, setResult] = useState<ClaimResult>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [replySaved, setReplySaved] = useState(false);

  useEffect(() => {
    let check = 0;
    function readLink() {
      const current = ++check;
      token.current = window.location.hash.slice(1);
      checkGuestClaim(token.current).then(
        (value) => { if (current === check) setResult(value); },
        () => { if (current === check) setResult({ state: "unavailable" }); },
      );
    }
    function changeLink() {
      setResult(undefined);
      setError("");
      setReplySaved(false);
      readLink();
    }
    readLink();
    window.addEventListener("hashchange", changeLink);
    return () => {
      check++;
      window.removeEventListener("hashchange", changeLink);
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const answer = new FormData(event.currentTarget).get("description") ?? "Guest will identify the item in person.";
    const questionId = result?.state === "submitted" ? result.question?.id : undefined;
    const submittedToken = token.current;
    saving.current = true;
    setPending(true);
    setError("");
    try {
      const response = await submitGuestClaim(submittedToken, answer, questionId);
      if (submittedToken !== token.current) return;
      if ("error" in response) setError(response.error);
      else {
        setResult(response);
        if (questionId && response.state === "submitted" && !response.question) setReplySaved(true);
      }
    } catch {
      if (submittedToken === token.current) setError("Your claim couldn’t be confirmed. Try again.");
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  if (!result) return <p className="fields" role="status">Checking your invitation…</p>;
  if (result.state === "submitted" && result.question) return <form key={result.question.id} className="fields" method="post" onSubmit={submit}>
    <p><strong>The hotel needs more detail</strong></p>
    <label className="field">{result.question.text}
      <textarea name="description" rows={5} maxLength={2000} required />
    </label>
    <p className="field-hint">{privateDetailsHint}</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Send reply"}</Button>
  </form>;
  if (result.state === "submitted") return <div className="fields" role="status">
    {replySaved && <p>Your reply was sent to the hotel.</p>}
    <strong>{result.outcome?.decision === "approved" ? "Claim approved" : result.outcome?.decision === "declined" ? "Claim declined" : "Claim received"}</strong>
    {!result.outcome && <p>{result.underReview ? "The hotel is reviewing your claim. Wait for confirmation before coming to collect the item." : "The hotel will review your claim."}</p>}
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
  if (result.state !== "open") return null;
  return (
    <form className="fields" method="post" onSubmit={submit}>
      {result.descriptionMode === "collection" ? <p>Submit your claim, then verify ownership in person with hotel staff.</p> : <div className="field">
        <label htmlFor="claim-description">{result.descriptionMode === "exterior" ? "Describe the exterior only, such as the color or material." : "What did you leave behind? Describe any detail that would help us recognize it."}</label>
        <textarea id="claim-description" name="description" rows={5} maxLength={2000} required />
      </div>}
      <p className="field-hint">{privateDetailsHint}</p>
      {error && <p role="alert" className="field-error">{error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Submitting…" : "Submit claim"}</Button>
    </form>
  );
}
