"use client";

import { useState, type FormEvent } from "react";
import { approveSensitiveRelease, askClaimQuestion, getClaimDetails, recordClaimHandover, reviewClaim, sendClaimApprovalEmail } from "@/app/claim-actions";
import { Button } from "@/components/ui/button";
import { claimDate } from "@/lib/claim-outcome";
import { formatDate, formatTime } from "@/lib/register";
import { deadlineStatus } from "@/lib/custody";
import { isUnlockable, privateDetailsHint, requiresSecureStorage } from "@/lib/item-safety";

type Details = Awaited<ReturnType<typeof getClaimDetails>>;
type Item = NonNullable<Details["item"]>;
type Claim = NonNullable<Details["claims"]>[number];
type Step = "approved" | "declined" | "pickup" | "shipment" | "question";
const emailLabels: Record<string, string> = {
  unsent: "Not sent", failed: "Send failed", uncertain: "Delivery unconfirmed", accepted: "Accepted by Resend",
};

export function ClaimTimeline({ data }: { data: Details }) {
  const item = data.item;
  if (!item) return null;
  const events: { label: string; date: Date }[] = (data.events ?? []).map(({ decision, manager, details, deadline, date }) => ({
    label: decision === "extended" ? `Hold extended · ${manager} · ${details} · New deadline ${deadline && claimDate(deadline)}` :
      `Donated · ${manager} · ${details}`,
    date,
  }));
  for (const claim of data.claims ?? []) {
    events.push({ label: "Claim submitted · " + claim.email, date: claim.submittedAt });
    for (const followup of claim.followups) {
      events.push({ label: "More detail requested · " + followup.askedBy, date: new Date(followup.askedAt) });
      if (followup.answeredAt) events.push({ label: "Guest replied · " + claim.email, date: new Date(followup.answeredAt) });
    }
    if (claim.decidedAt) events.push({ label: `Claim ${claim.decision} · ${claim.reviewer} · ${claim.email}`, date: claim.decidedAt });
    if (claim.managerApprovedAt) events.push({ label: `Manager approved sensitive release · ${claim.managerApprovedBy} · ${claim.email}`, date: claim.managerApprovedAt });
    if (claim.emailAt) events.push({ label: `Approval email · ${emailLabels[claim.emailStatus ?? "unsent"]} · ${claim.email}`, date: claim.emailAt });
    if (claim.handedAt) events.push({ label: `${claim.method === "shipment" ? "Shipped" : "Picked up"} · ${claim.handler}`, date: claim.handedAt });
  }
  for (const event of data.flagEvents ?? []) {
    events.push({ label: `Release flags · High-value ${event.highValue ? "on" : "off"} · Sensitive ${event.sensitive ? "on" : "off"} · ${event.staff}`, date: event.date });
  }
  for (const entry of data.resolutions ?? []) {
    const claim = data.claims?.find(claim => claim.id === entry.claimId);
    events.push({ label: `Verified dispute claim · ${entry.manager} · ${claim?.email ?? entry.claimId} · ${entry.reason}`, date: entry.date });
  }
  for (const invitation of data.invitations ?? []) {
    events.push({ label: `Claim invitation · ${invitation.delivery} · ${invitation.email}`, date: invitation.issuedAt });
  }
  events.sort((a, b) => a.date.getTime() - b.date.getTime());
  return <section className="claim-timeline" aria-label="Item timeline">
    <h3>Item timeline</h3>
    <ol>
      <li>{item.loggedAt ? `Item logged · ${claimDate(item.loggedAt)}` : `Item found · ${formatDate(item.foundAt)} at ${formatTime(item.foundAt)} (hotel time)`}</li>
      {events.map(({ label, date }, index) => <li key={index}>{label} · {claimDate(date)}</li>)}
    </ol>
  </section>;
}

export function ClaimReview({ itemId, item, claim, guest, manager, reload }: {
  itemId: string; item: Item; claim: Claim; guest: string; manager: boolean; reload: () => Promise<void>;
}) {
  const [step, setStep] = useState<Step>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(operation: () => Promise<{ error?: string }>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await operation();
      await reload();
      if (result.error) setError(result.error);
      else setStep(undefined);
    } catch { setError("The request could not be confirmed. Reopen the item to check its status."); }
    finally { setBusy(false); }
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("claim", claim.id);
    if (step === "approved" || step === "declined") {
      form.set("decision", step);
      void run(() => reviewClaim(itemId, form));
    } else if (step === "question") {
      void run(() => askClaimQuestion(itemId, form));
    } else if (step) {
      form.set("method", step);
      void run(() => recordClaimHandover(itemId, form));
    }
  }

  const secure = requiresSecureStorage(item.category);
  const awaitingReply = claim.followups.some(question => !question.answer);
  const closed = Boolean(item.handedAt || item.donatedAt);
  const reviewable = !claim.decision && !closed;
  const canApprove = reviewable && !awaitingReply && (!item.managerRequired || manager) && !item.disputed &&
    (!item.verifiedClaim || item.verifiedClaim === claim.id);
  const canHandover = !closed && item.releaseClaim === claim.id;
  const needsManagerApproval = !closed && item.managerRequired && item.approvedClaim === claim.id && !canHandover;
  const currentStep = reviewable || canHandover ? step : undefined;
  const select = (next: Step) => { setError(""); setStep(next); };
  return <section className="claim-review">
    <p><strong>{guest}</strong> · {claim.email}</p>
    <small>Claim {claim.id} · {claimDate(claim.submittedAt)}</small>
    <p><span className="claim-status">{claim.decision === "approved" ? "Approved" : claim.decision === "declined" ? "Declined" :
      awaitingReply ? "Needs more detail" : "Awaiting review"}</span></p>
    <p className="item-description">{claim.description}</p>
    {claim.followups.map(followup => <div className="claim-followup" key={followup.id}>
      <p className="item-description"><strong>Question</strong><br />{followup.question}</p>
      <p className="item-description"><strong>Guest reply</strong><br /><span>{followup.answer ?? "Awaiting reply"}</span></p>
    </div>)}
    {claim.decision === "declined" && <p>{item.donatedAt ? "Item donated after the hold expired." : "This claim is closed."}</p>}
    {claim.decision === "approved" && <>
      {needsManagerApproval && <p>Manager approval is required for this item.</p>}
      {needsManagerApproval && manager && <Button type="button" disabled={busy}
        onClick={() => void run(() => approveSensitiveRelease(itemId, claim.id))}>Approve sensitive release</Button>}
      <p><strong>Pickup deadline</strong><br />{claim.deadline && claimDate(claim.deadline)}
        {claim.deadline && !closed && <> · {deadlineStatus(claim.deadline, item.asOf)}</>}</p>
      <p><strong>{claim.location}</strong><br /><span className="item-description">{claim.instructions}</span></p>
      <p>Approval email · {emailLabels[claim.emailStatus ?? "unsent"]}</p>
      {canHandover && claim.emailStatus !== "accepted" && <Button type="button" variant="outline" disabled={busy} onClick={() => void run(() => sendClaimApprovalEmail(itemId, claim.id))}>
        {claim.emailStatus === "unsent" ? "Send approval email" : "Retry approval email"}
      </Button>}
    </>}
    {claim.method && <p><strong>{claim.method === "shipment" ? "Shipped" : "Picked up"}</strong><br />
      {claim.method === "shipment" ? `${claim.carrier} · ${claim.tracking}` : claim.recipient}<br />
      {claim.handler}{claim.handedAt && ` · ${claimDate(claim.handedAt)}`}
      {claim.demonstratedUnlock && <><br />Guest demonstrated unlock at pickup</>}
    </p>}
    {!currentStep && reviewable && <div className="review-buttons">
      {canApprove && <Button type="button" onClick={() => select("approved")}>Approve claim</Button>}
      <Button type="button" variant="outline" onClick={() => select("declined")}>Decline claim</Button>
      {!secure && !awaitingReply && <Button type="button" variant="outline" onClick={() => select("question")}>Needs more detail</Button>}
    </div>}
    {!closed && reviewable && item.managerRequired && !manager && <p>Manager approval is required for this item.</p>}
    {!currentStep && canHandover && <div className="review-buttons">
      <Button type="button" onClick={() => select("pickup")}>Record pickup</Button>
      {!secure && <Button type="button" variant="outline" onClick={() => select("shipment")}>Record shipment</Button>}
    </div>}
    {currentStep && <form onSubmit={confirm} className="review-confirm">
      <p><strong>Confirm {itemId} · {guest}</strong></p>
      {currentStep === "question" && <>
        <label className="field">Question for the guest<textarea name="question" required maxLength={1000} rows={3} /></label>
        <p className="field-hint">The guest can answer from their private link. Issue a fresh link if the previous one expired.</p>
      </>}
      {currentStep === "approved" && <>
        <label className="field">Pickup location<input name="location" required maxLength={160} /></label>
        <label className="field">Pickup instructions<textarea name="instructions" required maxLength={1500} rows={3} /></label>
        <p className="field-hint">The deadline is 14 days from approval. These instructions are shared with the guest.</p>
        <label><input type="checkbox" name="sendEmail" /> Send approval email now</label>
        <p className="field-hint">Email recipient · {claim.email}</p>
      </>}
      {currentStep === "declined" && <p>The item will remain in hotel custody.</p>}
      {currentStep === "pickup" && <>
        <label className="field">Recipient name<input name="recipient" required maxLength={120} /></label>
        {isUnlockable(item.category) && <label><input type="checkbox" name="unlock" required /> Guest demonstrated unlock at pickup</label>}
      </>}
      {currentStep === "shipment" && <>
        <label className="field">Carrier<input name="carrier" required maxLength={120} /></label>
        <label className="field">Tracking number<input name="tracking" required maxLength={120} /></label>
      </>}
      <p className="field-hint">{privateDetailsHint}</p>
      <div className="review-buttons">
        <Button type="submit" disabled={busy}>{currentStep === "question" ? "Save question" : currentStep === "approved" ? "Confirm approval" :
          currentStep === "declined" ? "Confirm decline" : currentStep === "pickup" ? "Confirm collection" : "Confirm dispatch"}</Button>
        <Button type="button" variant="outline" onClick={() => setStep(undefined)}>Cancel</Button>
      </div>
    </form>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </section>;
}
