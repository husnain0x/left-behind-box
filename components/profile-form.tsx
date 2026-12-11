"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, KeyRound, Save, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  preferredLanguageLabels,
  preferredLanguages,
  type PreferredLanguage,
} from "@/lib/staff-roles";

export function ProfileForm({
  initialName,
  email,
  roleLabel,
  workspaceScope,
  initialLanguage,
  aiUsage,
}: {
  initialName: string;
  email: string;
  roleLabel: string;
  workspaceScope: string;
  initialLanguage: PreferredLanguage;
  aiUsage: { used: number; limit: number; remaining: number };
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredLanguage>(initialLanguage);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{ text: string; error?: boolean }>();

  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<{ text: string; error?: boolean }>();

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profileBusy) return;
    setProfileBusy(true);
    setProfileNotice(undefined);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, preferredLanguage }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setProfileNotice({ text: data.error ?? "Profile changes couldn’t be saved.", error: true });
      } else {
        setProfileNotice({ text: "Profile preferences saved." });
        router.refresh();
      }
    } catch {
      setProfileNotice({ text: "Could not reach the server. Try again.", error: true });
    } finally {
      setProfileBusy(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (passwordBusy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = String(fields.get("currentPassword") ?? "");
    const newPassword = String(fields.get("newPassword") ?? "");
    const confirmPassword = String(fields.get("confirmPassword") ?? "");
    if (newPassword !== confirmPassword) {
      setPasswordNotice({ text: "New passwords do not match.", error: true });
      return;
    }

    setPasswordBusy(true);
    setPasswordNotice(undefined);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!response.ok) {
        setPasswordNotice({ text: data.error ?? "Password update failed.", error: true });
      } else {
        form.reset();
        setPasswordNotice({ text: data.message ?? "Password updated." });
      }
    } catch {
      setPasswordNotice({ text: "Could not reach the server. Try again.", error: true });
    } finally {
      setPasswordBusy(false);
    }
  }

  const quotaPct = Math.min(100, Math.round((aiUsage.used / Math.max(1, aiUsage.limit)) * 100));

  return (
    <div className="form-columns">
      <section className="form-panel" aria-labelledby="profile-heading">
        <div className="form-panel-header">
          <span className="section-icon"><UserRound aria-hidden="true" size={19} /></span>
          <h2 id="profile-heading">Account &amp; preferences</h2>
        </div>
        <form className="fields" onSubmit={saveProfile}>
          <div className="field">
            <label htmlFor="profile-email">Email</label>
            <input id="profile-email" type="email" value={email} disabled />
          </div>
          <div className="detail-pair">
            <div className="field">
              <label>Role</label>
              <p className="claim-status">{roleLabel}</p>
            </div>
            <div className="field">
              <label>Workspace boundary</label>
              <p className="claim-status">{workspaceScope}</p>
            </div>
          </div>
          <div className="field">
            <label htmlFor="profile-name">Display name</label>
            <input
              id="profile-name"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="profile-language">Preferred language</label>
            <select
              id="profile-language"
              name="preferredLanguage"
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as PreferredLanguage)}
            >
              {preferredLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {preferredLanguageLabels[lang]}
                </option>
              ))}
            </select>
            <p className="field-hint">
              The AI matching pipeline supports lost-item reports written in English, Urdu, and Roman Urdu.
            </p>
          </div>
          {profileNotice && (
            <div
              className={profileNotice.error ? "stay-form-error" : "stay-form-success"}
              role={profileNotice.error ? "alert" : "status"}
            >
              {!profileNotice.error && <CircleCheck aria-hidden="true" size={17} />}
              <p>{profileNotice.text}</p>
            </div>
          )}
          <div className="form-actions">
            <Button type="submit" disabled={profileBusy}>
              <Save aria-hidden="true" />{profileBusy ? "Saving…" : "Save preferences"}
            </Button>
          </div>
        </form>
      </section>

      <div className="room-groups">
        <section className="form-panel" aria-labelledby="quota-heading">
          <div className="form-panel-header">
            <h2 id="quota-heading">Daily AI usage allowance</h2>
          </div>
          <div className="fields">
            <p>
              <strong>{aiUsage.used}</strong> of <strong>{aiUsage.limit}</strong> AI analyses used today
              ({aiUsage.remaining} remaining).
            </p>
            <div className="score-track" aria-hidden="true">
              <div className="score-fill" style={{ width: `${quotaPct}%` }} />
            </div>
            <p className="field-hint">
              Cached re-checks for unchanged reports do not consume your daily allowance. Manual matching always remains available.
            </p>
          </div>
        </section>

        <section className="form-panel" aria-labelledby="password-heading">
          <div className="form-panel-header">
            <span className="section-icon"><KeyRound aria-hidden="true" size={19} /></span>
            <h2 id="password-heading">Change password</h2>
          </div>
          <form className="fields" onSubmit={savePassword}>
            <div className="field">
              <label htmlFor="current-password">Current password</label>
              <input id="current-password" name="currentPassword" type="password" autoComplete="current-password" required />
            </div>
            <div className="field">
              <label htmlFor="new-password">New password</label>
              <input id="new-password" name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
            </div>
            <div className="field">
              <label htmlFor="confirm-new-password">Confirm new password</label>
              <input id="confirm-new-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
            </div>
            {passwordNotice && (
              <div
                className={passwordNotice.error ? "stay-form-error" : "stay-form-success"}
                role={passwordNotice.error ? "alert" : "status"}
              >
                {!passwordNotice.error && <CircleCheck aria-hidden="true" size={17} />}
                <p>{passwordNotice.text}</p>
              </div>
            )}
            <div className="form-actions">
              <Button type="submit" variant="outline" disabled={passwordBusy}>
                {passwordBusy ? "Updating…" : "Update password"}
              </Button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
