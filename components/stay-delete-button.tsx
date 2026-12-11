"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { removeGuestStay } from "@/app/actions";
import { Button } from "@/components/ui/button";

export function StayDeleteButton({ stayId, guestName }: { stayId: string; guestName: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirmDelete() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await removeGuestStay(stayId);
      if (result.error) {
        setError(result.error);
      } else {
        setConfirming(false);
        router.refresh();
      }
    } catch {
      setError("Could not delete this stay.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stay-delete-wrap">
      {confirming ? (
        <div className="review-buttons">
          <Button type="button" disabled={busy} onClick={() => void confirmDelete()}>
            {busy ? "Deleting…" : "Confirm delete"}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="compact-btn"
          aria-label={`Delete stay for ${guestName}`}
          onClick={() => {
            setConfirming(true);
            setError("");
          }}
        >
          <Trash2 aria-hidden="true" size={14} />Remove
        </Button>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
