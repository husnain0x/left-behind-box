"use client";

import { useState, type FormEvent } from "react";
import { getClaimDetails, recordClaimHandover, reviewClaim, sendClaimApprovalEmail } from "@/app/claim-actions";
import { Button } from "@/components/ui/button";
import { claimDate } from "@/lib/claim-outcome";
import { formatDate, formatTime } from "@/lib/register";
import { deadlineStatus } from "@/lib/custody";

type Item = NonNullable<Awaited<ReturnType<typeof getClaimDetails>>["item"]>;
type Step = "approved" | "declined" | "pickup" | "shipment";
const emailLabels: Record<string, string> = {
  unsent: "Not sent", failed: "Send failed", uncertain: "Delivery unconfirmed", accepted: "Accepted by Resend",
};

type HoldEvents = NonNullable<Awaited<ReturnType<typeof getClaimDetails>>["events"]>;

export function ClaimTimeline({ item, custodyEvents }: { item: Item; custodyEvents: HoldEvents }) {
  const events: { label: string; date: Date }[] = custodyEvents.map(({ decision, manager, details, deadline, date }) => ({
    label: decision === "extended" ? `Hold extended · ${manager} · ${details} · New deadline ${deadline && claimDate(deadline)}` :
      `Donated · ${manager} · ${details}`,
    date,
  }));
  if (item.submittedAt) events.push({ label: "Claim submitted", date: item.submittedAt });
  if (item.decidedAt) {
    events.push({ label: `Claim ${item.decision} · ${item.reviewer}`, date: item.decidedAt });
    if (item.decision === "approved" && item.emailAt) events.push({ label: `Approval email · ${emailLabels[item.emailStatus ?? "unsent"]}`, date: item.emailAt });
  }
  if (item.handedAt) events.push({ label: `${item.method === "shipment" ? "Shipped" : "Picked up"} · ${item.handler}`, date: item.handedAt });
  events.sort((a, b) => a.date.getTime() - b.date.getTime());
  return (
    <section className="claim-timeline" aria-label="Item timeline">
      <h3>Item timeline</h3>
      <ol>
        <li>{item.loggedAt ? `Item logged · ${claimDate(item.loggedAt)}` : `Item found · ${formatDate(item.foundAt)} at ${formatTime(item.foundAt)} (hotel time)`}</li>
        {item.delivery && <li>Claim invitation · {item.submittedAt ? "Used" : item.delivery}</li>}
        {events.map(({ label, date }) => <li key={`${date.getTime()}:${label}`}>{label} · {claimDate(date)}</li>)}
      </ol>
    </section>
  );
}

export function ClaimReview({ itemId, item, reload }: { itemId: string; item: Item; reload: () => Promise<void> }) {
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
    if (step === "approved" || step === "declined") {
      form.set("decision", step);
      void run(() => reviewClaim(itemId, form));
    } else if (step) {
      form.set("method", step);
      void run(() => recordClaimHandover(itemId, form));
    }
  }

  const currentStep = !item.decision ? step : item.decision === "approved" && !item.method && (step === "pickup" || step === "shipment") ? step : undefined;
  const select = (next: Step) => { setError(""); setStep(next); };
  return (
    <div className="claim-review">
      <span className="claim-status">{item.decision === "approved" ? "Approved" : item.decision === "declined" ? "Declined" : "Awaiting review"}</span>
      <p className="item-description">{item.description}</p>
      {item.decision === "declined" && <p>{item.donatedAt ? "Item donated after the hold expired." : "Item remains in hotel custody."}</p>}
      {item.decision === "approved" && (
        <>
          <p><strong>Pickup deadline</strong><br />{item.deadline && claimDate(item.deadline)}
            {item.deadline && !item.method && <> · {deadlineStatus(item.deadline, item.asOf)}</>}</p>
          <p><strong>{item.location}</strong><br /><span className="item-description">{item.instructions}</span></p>
          <p>Approval email · {emailLabels[item.emailStatus ?? "unsent"]}</p>
          {item.claimEmail && <p>Recipient · {item.claimEmail}</p>}
          {item.emailStatus !== "accepted" && <Button type="button" variant="outline" disabled={busy} onClick={() => void run(() => sendClaimApprovalEmail(itemId))}>
            {item.emailStatus === "unsent" ? "Send approval email" : "Retry approval email"}
          </Button>}
        </>
      )}
      {item.method && <p><strong>{item.method === "shipment" ? "Shipped" : "Picked up"}</strong><br />
        {item.method === "shipment" ? `${item.carrier} · ${item.tracking}` : item.recipient}<br />
        {item.handler}{item.handedAt && ` · ${claimDate(item.handedAt)}`}
      </p>}
      {!currentStep && !item.decision && <div className="review-buttons">
        <Button type="button" onClick={() => select("approved")}>Approve claim</Button>
        <Button type="button" variant="outline" onClick={() => select("declined")}>Decline claim</Button>
      </div>}
      {!currentStep && item.decision === "approved" && !item.method && <div className="review-buttons">
        <Button type="button" onClick={() => select("pickup")}>Record pickup</Button>
        <Button type="button" variant="outline" onClick={() => select("shipment")}>Record shipment</Button>
      </div>}
      {currentStep && <form onSubmit={confirm} className="review-confirm">
        <p><strong>Confirm {itemId} · {item.guest}</strong></p>
        {currentStep === "approved" && <>
          <label className="field">Pickup location<input name="location" required maxLength={160} /></label>
          <label className="field">Pickup instructions<textarea name="instructions" required maxLength={1500} rows={3} /></label>
          <p className="field-hint">The deadline is 14 days from approval. These instructions are shared with the guest.</p>
          <label><input type="checkbox" name="sendEmail" /> Send approval email now</label>
          {item.claimEmail && <p className="field-hint">Email recipient · {item.claimEmail}</p>}
        </>}
        {currentStep === "declined" && <p>The item will remain in hotel custody.</p>}
        {currentStep === "pickup" && <label className="field">Recipient name<input name="recipient" required maxLength={120} /></label>}
        {currentStep === "shipment" && <>
          <label className="field">Carrier<input name="carrier" required maxLength={120} /></label>
          <label className="field">Tracking number<input name="tracking" required maxLength={120} /></label>
        </>}
        <div className="review-buttons">
          <Button type="submit" disabled={busy}>{currentStep === "approved" ? "Confirm approval" : currentStep === "declined" ? "Confirm decline" : currentStep === "pickup" ? "Confirm collection" : "Confirm dispatch"}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setStep(undefined)}>Cancel</Button>
        </div>
      </form>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
