"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Loader2, LogOut, Save, Shield } from "lucide-react";
import { toast } from "sonner";
import type { GuestSession } from "@/lib/guest-session";

export function GuestProfileClient({ guest }: { guest: GuestSession }) {
  const router = useRouter();
  const [name, setName] = useState(guest.name);
  const [phone, setPhone] = useState(guest.phone ?? "");
  const [preferredLanguage, setPreferredLanguage] = useState(guest.preferredLanguage);
  const [bedPreference, setBedPreference] = useState(guest.bedPreference ?? "no_preference");
  const [floorPreference, setFloorPreference] = useState(guest.floorPreference ?? "no_preference");
  const [quietRoomPreferred, setQuietRoomPreferred] = useState(guest.quietRoomPreferred);
  const [accessibilityNotes, setAccessibilityNotes] = useState(guest.accessibilityNotes ?? "");
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/guest/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone: phone.trim() || null,
          preferredLanguage,
          bedPreference,
          floorPreference,
          quietRoomPreferred,
          accessibilityNotes: accessibilityNotes.trim() || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) toast.error(data.error ?? "Unable to update profile.");
      else {
        toast.success("Profile and stay preferences saved.");
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordChange(e: FormEvent) {
    e.preventDefault();
    setPwSaving(true);
    try {
      const res = await fetch("/api/guest/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "change_password", currentPassword, newPassword }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) toast.error(data.error ?? "Unable to change password.");
      else {
        toast.success(data.message ?? "Password updated.");
        setCurrentPassword("");
        setNewPassword("");
      }
    } finally {
      setPwSaving(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/guest-auth/sign-out", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <div className="grid gap-8 lg:grid-cols-12 items-start">
      <form onSubmit={handleSaveProfile} className="lg:col-span-7 elaris-card border-[#D4AF37]/30 p-7 space-y-5">
        <div>
          <p className="elaris-eyebrow">Guest Profile</p>
          <h2 className="elaris-serif text-3xl text-[#F8F4E9] mt-1">Personal Details &amp; Stay Preferences</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="gp-name" className="block text-xs text-[#C9A96E] mb-1">Full Name</label>
            <input id="gp-name" value={name} onChange={(e) => setName(e.target.value)} required className="elaris-input text-sm" />
          </div>
          <div>
            <label htmlFor="gp-phone" className="block text-xs text-[#C9A96E] mb-1">Phone Number</label>
            <input id="gp-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="elaris-input text-sm" placeholder="+92 300 0000000" />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="gp-lang" className="block text-xs text-[#C9A96E] mb-1">Language</label>
            <select id="gp-lang" value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value as GuestSession["preferredLanguage"])} className="elaris-select text-sm">
              <option value="en">English</option>
              <option value="ur">Urdu (اردو)</option>
              <option value="ur-Latn">Roman Urdu</option>
            </select>
          </div>
          <div>
            <label htmlFor="gp-bed" className="block text-xs text-[#C9A96E] mb-1">Bed Preference</label>
            <select id="gp-bed" value={bedPreference} onChange={(e) => setBedPreference(e.target.value as NonNullable<GuestSession["bedPreference"]>)} className="elaris-select text-sm">
              <option value="no_preference">No preference</option>
              <option value="king">King Bed</option>
              <option value="twin">Twin Beds</option>
              <option value="suite">Private Suite</option>
            </select>
          </div>
          <div>
            <label htmlFor="gp-floor" className="block text-xs text-[#C9A96E] mb-1">Floor Preference</label>
            <select id="gp-floor" value={floorPreference} onChange={(e) => setFloorPreference(e.target.value as NonNullable<GuestSession["floorPreference"]>)} className="elaris-select text-sm">
              <option value="no_preference">No preference</option>
              <option value="high">High Floor</option>
              <option value="mid">Mid Floor</option>
              <option value="low">Lower Floor</option>
            </select>
          </div>
        </div>

        <label className="inline-flex items-center gap-2.5 text-sm text-[#D8D1C3] cursor-pointer">
          <input type="checkbox" checked={quietRoomPreferred} onChange={(e) => setQuietRoomPreferred(e.target.checked)} className="accent-[#D4AF37]" />
          Prefer Quiet Wing suites when available
        </label>

        <div>
          <label htmlFor="gp-acc" className="block text-xs text-[#C9A96E] mb-1">Accessibility Notes (Optional)</label>
          <textarea id="gp-acc" rows={3} value={accessibilityNotes} onChange={(e) => setAccessibilityNotes(e.target.value)} maxLength={300} placeholder="e.g. Step-free entrance, elevator proximity" className="elaris-textarea text-sm" />
        </div>

        <button type="submit" disabled={saving} className="elaris-btn-gold text-sm">
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          <span>{saving ? "Saving…" : "Save Preferences"}</span>
        </button>
      </form>

      <div className="lg:col-span-5 space-y-6">
        <form onSubmit={handlePasswordChange} className="elaris-card p-7 space-y-4">
          <div className="flex items-center gap-2 text-[#C9A96E]">
            <Shield size={18} className="text-[#D4AF37]" />
            <h2 className="elaris-serif text-2xl text-[#F8F4E9]">Account Security</h2>
          </div>
          <div>
            <label htmlFor="gp-cur-pw" className="block text-xs text-[#C9A96E] mb-1">Current Password</label>
            <input id="gp-cur-pw" type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="elaris-input text-sm" />
          </div>
          <div>
            <label htmlFor="gp-new-pw" className="block text-xs text-[#C9A96E] mb-1">New Password</label>
            <input id="gp-new-pw" type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="elaris-input text-sm" />
          </div>
          <button type="submit" disabled={pwSaving} className="elaris-btn-outline w-full text-xs">
            {pwSaving ? "Updating…" : "Change Password"}
          </button>
        </form>

        <div className="elaris-card p-6 space-y-3">
          <p className="text-xs text-[#A89F8E]">Signed in as <strong className="text-[#F8F4E9]">{guest.email}</strong> (Daily AI Concierge allowance: {guest.aiDailyLimit} requests).</p>
          <button type="button" onClick={handleSignOut} className="elaris-btn-outline w-full text-xs">
            <LogOut size={14} /> Sign Out of Guest Portal
          </button>
        </div>
      </div>
    </div>
  );
}
