"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CircleCheck, HelpCircle, Lock, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { privateDetailsHint } from "@/lib/item-safety";

type StatusPayload =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "invalid" }
  | {
      state: "valid";
      category: string;
      submittedAt: string;
      statusLabel: string;
      replySaved?: boolean;
      openClarification: { id: string; question: string } | null;
    };

export function ReportStatusClient() {
  const [token, setToken] = useState("");
  const [manualToken, setManualToken] = useState("");
  const [payload, setPayload] = useState<StatusPayload>({ state: "idle" });
  const [error, setError] = useState("");
  const [pendingReply, setPendingReply] = useState(false);

  async function lookupToken(candidateToken: string) {
    const cleaned = candidateToken.trim();
    if (!cleaned) {
      setPayload({ state: "idle" });
      return;
    }
    setToken(cleaned);
    setPayload({ state: "loading" });
    setError("");
    try {
      const response = await fetch("/api/public/report-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check", token: cleaned }),
      });
      const data = (await response.json()) as StatusPayload & { error?: string };
      if (!response.ok) {
        setError(data.error ?? "We couldn’t check this status link right now.");
        setPayload({ state: "idle" });
      } else {
        setPayload(data);
      }
    } catch {
      setError("Could not reach the server. Please refresh and try again.");
      setPayload({ state: "idle" });
    }
  }

  useEffect(() => {
    const hashToken = window.location.hash.replace(/^#/, "").trim();
    if (!hashToken) return;
    let active = true;
    fetch("/api/public/report-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "check", token: hashToken }),
    })
      .then(async (response) => {
        const data = (await response.json()) as StatusPayload & { error?: string };
        if (!active) return;
        setToken(hashToken);
        if (!response.ok) {
          setError(data.error ?? "We couldn’t check this status link right now.");
          setPayload({ state: "idle" });
        } else {
          setPayload(data);
        }
      })
      .catch(() => {
        if (active) {
          setError("Could not reach the server. Please refresh and try again.");
          setPayload({ state: "idle" });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function submitReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingReply || payload.state !== "valid" || !payload.openClarification) return;
    const form = event.currentTarget;
    const answer = String(new FormData(form).get("answer") ?? "").trim();
    if (!answer) return;

    setPendingReply(true);
    setError("");
    try {
      const response = await fetch("/api/public/report-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reply",
          token,
          clarificationId: payload.openClarification.id,
          answer,
        }),
      });
      const data = (await response.json()) as Partial<StatusPayload> & { error?: string; replySaved?: boolean; statusLabel?: string };
      if (!response.ok) {
        setError(data.error ?? "Your reply couldn’t be saved. Please try again.");
      } else {
        setPayload({
          ...payload,
          replySaved: true,
          statusLabel: data.statusLabel ?? "Additional detail received — under staff review",
          openClarification: null,
        });
      }
    } catch {
      setError("Could not reach the server. Your text is still here — please try again.");
    } finally {
      setPendingReply(false);
    }
  }

  return (
    <div className="fields">
      {payload.state === "idle" && (
        <form
          className="fields"
          style={{ padding: 0 }}
          onSubmit={(e) => {
            e.preventDefault();
            void lookupToken(manualToken);
          }}
        >
          <label className="field">
            Private tracking code
            <input
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Paste the tracking code from your lost-report confirmation"
              required
            />
          </label>
          <Button type="submit">
            <Search aria-hidden="true" size={16} />Check report status
          </Button>
        </form>
      )}

      {payload.state === "loading" && <p role="status">Checking your private report link…</p>}

      {payload.state === "invalid" && (
        <div className="fields" style={{ padding: 0 }}>
          <p className="field-error" role="alert">
            This report tracking code wasn’t recognized. Check the link from your report confirmation and try again.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setPayload({ state: "idle" });
              setManualToken("");
            }}
          >
            Enter another code
          </Button>
        </div>
      )}

      {payload.state === "valid" && (
        <div className="fields" style={{ padding: 0 }}>
          <div className="status-summary-card">
            <p className="claim-status">{payload.statusLabel}</p>
            <p>
              <strong>Reported category:</strong> {payload.category}
            </p>
            <p className="field-hint">
              Submitted {new Date(payload.submittedAt).toLocaleString()}
            </p>
          </div>

          {payload.replySaved && (
            <div className="stay-form-success" role="status">
              <CircleCheck aria-hidden="true" size={18} />
              <p>
                Thank you. Your extra details were saved securely for hotel staff review. If staff verify a match,
                they will reach out via your email with a private claim link.
              </p>
            </div>
          )}

          {payload.openClarification ? (
            <form className="clarify-guest-box" onSubmit={submitReply}>
              <p className="eyebrow muted-eyebrow">
                <HelpCircle aria-hidden="true" size={15} /> Hotel clarification request
              </p>
              <label className="field">
                {payload.openClarification.question}
                <textarea
                  name="answer"
                  rows={4}
                  maxLength={2000}
                  required
                  placeholder="Share any distinguishing mark, brand, model, or accessory detail…"
                />
              </label>
              <p className="field-hint">{privateDetailsHint}</p>
              {error && <p className="field-error" role="alert">{error}</p>}
              <Button type="submit" disabled={pendingReply}>
                {pendingReply ? "Sending details…" : "Send additional details"}
              </Button>
            </form>
          ) : (
            !payload.replySaved && (
              <p className="shared-location-note">
                <Lock aria-hidden="true" size={16} />
                No additional questions are pending right now. For security, hotel found-item details are never shown on
                this page; front-desk staff will contact you if a match is verified.
              </p>
            )
          )}
        </div>
      )}

      {error && payload.state !== "valid" && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
