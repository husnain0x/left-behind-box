"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { confirmClaimStay, getClaimDetails, inviteGuest } from "@/app/claim-actions";
import { Button } from "@/components/ui/button";
import { ClaimReview } from "@/components/claim-review";
import { formatDate, formatTime } from "@/lib/register";

export type ClaimDetails = Awaited<ReturnType<typeof getClaimDetails>>;

export function ItemClaim({ itemId, data, setData }: {
  itemId: string; data?: ClaimDetails; setData: (data: ClaimDetails) => void;
}) {
  const router = useRouter();
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let active = true;
    getClaimDetails(itemId).then(
      (result) => { if (active) setData(result); },
      () => { if (active) setData({ error: "Claim details couldn’t load. Reopen the item to try again." }); },
    );
    return () => { active = false; };
  }, [itemId, setData]);

  const item = data?.item;
  async function update(send: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (send && item?.stayId) {
        const result = await inviteGuest(itemId, item.stayId);
        if (result.error) setError(result.error);
        else setSent(Boolean(result.accepted));
      } else {
        const result = await confirmClaimStay(itemId, choice);
        if (result.error) setError(result.error);
        else { setData(await getClaimDetails(itemId)); router.refresh(); }
      }
    } catch {
      setError("The request could not be confirmed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="item-claim">
      <dt>Guest claim</dt>
      <dd>
        {!data && <p role="status">Loading claim details…</p>}
        {data?.error && <p role="alert" className="field-error">{data.error}</p>}
        {item?.claimId ? (
          <>
            <ClaimReview itemId={itemId} item={item} reload={async () => setData(await getClaimDetails(itemId))} />
            <small>Claim {item.claimId}{item.submittedAt && <><br />{new Date(item.submittedAt).toLocaleString()}</>}</small>
          </>
        ) : item?.donatedAt ? <p>Item donated. Claim invitations are closed.</p> : item?.stayId ? (
          <>
            <p>Invitation recipient</p>
            <strong>{item.guest}</strong><p>{item.email}</p>
            {sent || item.delivery === "sent" ? (
              <p className="claim-status" role="status">Invitation accepted by email provider</p>
            ) : (
              <>
                {item.delivery === "expired" && <p className="field-hint">The previous invitation expired.</p>}
                <Button type="button" disabled={busy} onClick={() => void update(true)}>
                  {busy ? "Sending…" : item.delivery === "failed" || item.delivery === "pending" || error ? "Retry claim invitation" : "Send claim invitation"}
                </Button>
              </>
            )}
          </>
        ) : item?.room && data?.choices?.length ? (
          <>
            <div className="field">
              <label htmlFor={`claim-match-${itemId}`}>Choose the linked stay</label>
              <select id={`claim-match-${itemId}`} value={choice} onChange={(event) => setChoice(event.target.value)}>
                <option value="">Choose a stay</option>
                {data.choices.map((stay) => <option key={stay.id} value={stay.id}>
                  {stay.guest} · {formatDate(stay.checkIn)} {formatTime(stay.checkIn)} to {formatDate(stay.checkout)} {formatTime(stay.checkout)}
                </option>)}
              </select>
            </div>
            <Button type="button" disabled={busy || !choice} onClick={() => void update(false)}>Confirm stay</Button>
          </>
        ) : item ? <p>Link a guest stay before sending an invitation.</p> : null}
        {error && <p className="field-error" role="alert">{error}</p>}
      </dd>
    </div>
  );
}
