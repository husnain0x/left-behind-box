"use client";

import { useEffect, useState, type FormEvent } from "react";
import { changeReleaseFlags, confirmClaimStay, getClaimDetails, inviteGuest, resolveClaimDispute } from "@/app/claim-actions";
import { Button } from "@/components/ui/button";
import { ClaimReview } from "@/components/claim-review";
import { formatDate, formatTime } from "@/lib/register";
import { claimDate } from "@/lib/claim-outcome";
import { privateDetailsHint } from "@/lib/item-safety";

export type ClaimDetails = Awaited<ReturnType<typeof getClaimDetails>>;

export function ItemClaim({ itemId, data, setData }: {
  itemId: string; data?: ClaimDetails; setData: (data: ClaimDetails) => void;
}) {
  const [stay, setStay] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getClaimDetails(itemId).then(
      (result) => { if (active) setData(result); },
      () => { if (active) setData({ error: "Claim details couldn’t load. Reopen the item to try again." }); },
    );
    return () => { active = false; };
  }, [itemId, setData]);

  const item = data?.item;
  const contacts = data?.contacts ?? [];
  const stays = contacts.filter(contact => contact.source === "stay");
  const available = contacts.filter(contact => contact.source === "report" || item?.stayId);
  const recipient = available.find(contact => contact.id === source) ?? available.find(contact => contact.primaryStay) ??
    (available.length === 1 ? available[0] : undefined);
  const claims = data?.claims ?? [];
  const closed = Boolean(item?.donatedAt || item?.handedAt);

  async function reload() { setData(await getClaimDetails(itemId)); }

  async function update(operation: () => Promise<{ error?: string }>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await operation();
      await reload();
      if (result.error) setError(result.error);
    } catch { setError("The request could not be confirmed. Refresh before retrying."); }
    finally { setBusy(false); }
  }

  function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void update(() => resolveClaimDispute(itemId, form));
  }

  return <div className="item-claim">
    <dt>Guest claims</dt>
    <dd className="claim-workflow">
      {!data && <p role="status">Loading claim details…</p>}
      {data?.error && <p role="alert" className="field-error">{data.error}</p>}
      {item && (item.highValue || item.managerRequired) && <p>
        {item.highValue && <span className="claim-status">High-value</span>}{" "}
        {item.sensitive && <span className="claim-status">Sensitive</span>}
        {item.managerRequired && <span className="claim-status">Manager approval required</span>}
      </p>}
      {item && data?.manager && !closed && <details>
        <summary>Edit release flags</summary>
        <form className="review-confirm" key={`${item.highValue}:${item.sensitive}`} onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void update(() => changeReleaseFlags(itemId, form));
        }}>
          <label><input type="checkbox" name="highValue" defaultChecked={item.highValue} /> High-value</label>
          <label><input type="checkbox" name="sensitive" defaultChecked={item.sensitive} /> Sensitive</label>
          {item.managerRequired && !item.sensitive && !item.highValue && <p className="field-hint">This category always requires manager approval.</p>}
          <Button disabled={busy}>Save release flags</Button>
        </form>
      </details>}
      {item?.disputed && !closed && <section className="review-confirm">
        <strong>Disputed claim · pickup and shipment on hold</strong>
        {data?.manager ? <form className="review-confirm" onSubmit={resolve}>
          <label className="field">Verified claim<select name="claim" required defaultValue=""><option value="">Choose a verified claimant</option>
            {claims.filter(claim => claim.decision !== "declined").map(claim => <option value={claim.id} key={claim.id}>{claim.email} · {claim.id}</option>)}
          </select></label>
          <label className="field">Verification reason<textarea name="reason" maxLength={500} required /></label>
          <p className="field-hint">{privateDetailsHint}</p>
          <Button disabled={busy}>Record verified claim</Button>
        </form> : <p>A manager must select the verified claim and record a reason.</p>}
      </section>}
      {item?.verifiedClaim && !closed && <p className="claim-status">Manager selected a verified claim</p>}
      {item && claims.map(claim => <ClaimReview key={claim.id} itemId={itemId} item={item} claim={claim}
        guest={contacts.find(contact => contact.email === claim.email)?.guest ?? claim.email}
        manager={Boolean(data?.manager)} reload={reload} />)}
      {closed && !claims.length && <p>This item has left hotel custody. Claim invitations are closed.</p>}
      {item && !closed && !item.stayId && stays.length > 0 && <section className="review-confirm">
        <div className="field">
          <label htmlFor={`claim-match-${itemId}`}>Choose the linked stay</label>
          <select id={`claim-match-${itemId}`} value={stay} onChange={event => setStay(event.target.value)}>
            <option value="">Choose a stay</option>
            {stays.map(contact => <option key={contact.id} value={contact.id}>
              {contact.guest} · {contact.checkIn && formatDate(contact.checkIn)} {contact.checkIn && formatTime(contact.checkIn)}
              {" to "}{contact.checkout && formatDate(contact.checkout)} {contact.checkout && formatTime(contact.checkout)}
            </option>)}
          </select>
        </div>
        <Button type="button" disabled={busy || !stay} onClick={() => void update(() => confirmClaimStay(itemId, stay))}>Confirm stay</Button>
      </section>}
      {item && !closed && available.length > 0 && <section className="review-confirm">
        {available.length > 1 && <label className="field">Invitation contact
          <select value={recipient?.id ?? ""} onChange={event => setSource(event.target.value)}>
            <option value="">Choose a contact</option>
            {available.map(contact => <option value={contact.id} key={contact.id}>
              {contact.guest} · {contact.email} · {contact.source === "report" ? "Matched report" : contact.primaryStay ? "Linked stay" : "Other room stay"}
            </option>)}
          </select>
        </label>}
        {recipient && <>
          <p>Invitation recipient</p>
          <strong>{recipient.guest}</strong><p>{recipient.email}</p>
          {recipient.delivery === "sent" && <p className="claim-status" role="status">Invitation accepted by email provider</p>}
          {recipient.expiresAt && recipient.delivery !== "failed" && <p className="field-hint">
            {recipient.delivery === "expired" ? "Previous link expired " : "Latest link expires "}{claimDate(recipient.expiresAt)}
          </p>}
          <Button type="button" disabled={busy} onClick={() => void update(() => inviteGuest(itemId, recipient.id, recipient.delivery === "sent" ? recipient.nonce ?? undefined : undefined))}>
            {busy ? "Saving…" : recipient.delivery === "expired" || recipient.delivery === "sent" ? "Issue fresh claim link" :
              recipient.delivery === "failed" || recipient.delivery === "pending" ? "Retry claim invitation" : "Send claim invitation"}
          </Button>
        </>}
      </section>}
      {item && !closed && !available.length && !stays.length && <p>Match a lost-item report or link a guest stay before sending an invitation.</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </dd>
  </div>;
}
