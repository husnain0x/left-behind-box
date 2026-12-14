"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";

export function GuestLoginForm({ nextPath = "/guest" }: { nextPath?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/guest-auth/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, rememberMe }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Invalid email address or password.");
        return;
      }
      const safeNext = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/guest";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Could not reach the authentication server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="guest-login-email" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
          Email Address
        </label>
        <input
          id="guest-login-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="elaris-input"
          placeholder="you@example.com"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="guest-login-password" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E]">
            Password
          </label>
          <Link href="/guest/reset-password" className="text-xs text-[#C9A96E] hover:text-[#E8CF91]">
            Forgot password?
          </Link>
        </div>
        <input
          id="guest-login-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="elaris-input"
        />
      </div>

      <label className="inline-flex items-center gap-2 text-xs text-[#D8D1C3] cursor-pointer">
        <input
          type="checkbox"
          checked={rememberMe}
          onChange={(e) => setRememberMe(e.target.checked)}
          className="accent-[#D4AF37]"
        />
        Keep me signed in on this device
      </label>

      {error && (
        <p className="rounded border border-[#E26D5C]/50 bg-[#E26D5C]/10 px-3.5 py-2.5 text-xs text-[#F2B5AC]" role="alert">
          {error}
        </p>
      )}

      <button type="submit" disabled={pending} className="elaris-btn-gold w-full">
        {pending ? <Loader2 size={16} className="animate-spin" /> : null}
        <span>{pending ? "Signing In…" : "Sign In to Guest Portal"}</span>
        {!pending && <ArrowRight size={16} />}
      </button>
    </form>
  );
}

function evaluatePasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: "", color: "bg-white/10" };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || (/[a-z]/.test(pw) && /[A-Z]/.test(pw))) score += 1;
  if (score <= 1) return { score: 1, label: "Weak — add length & numbers", color: "bg-[#E26D5C]" };
  if (score === 2) return { score: 2, label: "Fair — consider uppercase or symbols", color: "bg-amber-400" };
  if (score === 3) return { score: 3, label: "Strong password", color: "bg-[#D4AF37]" };
  return { score: 4, label: "Excellent password", color: "bg-[#5FB889]" };
}

export function GuestRegisterForm({ nextPath = "/guest" }: { nextPath?: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const strength = evaluatePasswordStrength(password);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    setFieldErrors({});

    if (password !== confirmPassword) {
      setFieldErrors({ confirmPassword: "Passwords do not match." });
      setError("Passwords do not match.");
      return;
    }
    if (!termsAccepted) {
      setFieldErrors({ termsAccepted: "Please accept the Terms and Privacy Policy." });
      setError("Please accept the Terms and Privacy Policy.");
      return;
    }

    setPending(true);
    try {
      const res = await fetch("/api/guest-auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone: phone.trim() || null,
          password,
          confirmPassword,
          termsAccepted,
          marketingOptIn,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        fieldErrors?: Record<string, string>;
        signedIn?: boolean;
      };
      if (!res.ok) {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        setError(data.error ?? "Unable to create your guest account.");
        return;
      }
      const safeNext = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/guest";
      router.push(data.signedIn ? safeNext : "/guest/login");
      router.refresh();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="guest-reg-name" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
          Full Name
        </label>
        <input
          id="guest-reg-name"
          name="name"
          type="text"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="elaris-input"
          placeholder="e.g. Zainab Farooq"
        />
        {fieldErrors.name && <p className="text-xs text-[#F2B5AC] mt-1">{fieldErrors.name}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="guest-reg-email" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
            Email Address
          </label>
          <input
            id="guest-reg-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="elaris-input"
            placeholder="you@example.com"
          />
          {fieldErrors.email && <p className="text-xs text-[#F2B5AC] mt-1">{fieldErrors.email}</p>}
        </div>
        <div>
          <label htmlFor="guest-reg-phone" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
            Phone (Optional)
          </label>
          <input
            id="guest-reg-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="elaris-input"
            placeholder="+92 300 0000000"
          />
          {fieldErrors.phone && <p className="text-xs text-[#F2B5AC] mt-1">{fieldErrors.phone}</p>}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="guest-reg-password" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
            Password
          </label>
          <div className="relative">
            <input
              id="guest-reg-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="elaris-input pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-[#A89F8E] hover:text-[#E8CF91]"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {password ? (
            <div className="mt-2 space-y-1">
              <div className="grid grid-cols-4 gap-1" aria-hidden="true">
                {[1, 2, 3, 4].map((step) => (
                  <span
                    key={step}
                    className={`h-1 rounded-full transition-colors ${step <= strength.score ? strength.color : "bg-white/10"}`}
                  />
                ))}
              </div>
              <p className="text-[0.68rem] text-[#A89F8E]">{strength.label}</p>
            </div>
          ) : (
            <p className="text-[0.7rem] text-[#A89F8E] mt-1">8+ chars, at least 1 letter &amp; 1 number.</p>
          )}
          {fieldErrors.password && <p className="text-xs text-[#F2B5AC] mt-1">{fieldErrors.password}</p>}
        </div>
        <div>
          <label htmlFor="guest-reg-confirm" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
            Confirm Password
          </label>
          <input
            id="guest-reg-confirm"
            name="confirmPassword"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="elaris-input"
          />
          {fieldErrors.confirmPassword && <p className="text-xs text-[#F2B5AC] mt-1">{fieldErrors.confirmPassword}</p>}
        </div>
      </div>

      <div className="space-y-2.5 pt-1">
        <label className="flex items-start gap-2.5 text-xs text-[#D8D1C3] cursor-pointer">
          <input
            id="guest-reg-terms"
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            className="accent-[#D4AF37] mt-0.5 h-4 w-4 shrink-0"
          />
          <span>
            I agree to Élaris Hotels’{" "}
            <Link href="/terms" className="text-[#E8CF91] underline">Terms &amp; Booking Policy</Link> and{" "}
            <Link href="/privacy" className="text-[#E8CF91] underline">Privacy &amp; AI Policy</Link>. <strong className="text-[#E8CF91]">(Required)</strong>
          </span>
        </label>

        <label className="flex items-start gap-2.5 text-xs text-[#A89F8E] cursor-pointer">
          <input
            id="guest-reg-marketing"
            type="checkbox"
            checked={marketingOptIn}
            onChange={(e) => setMarketingOptIn(e.target.checked)}
            className="accent-[#D4AF37] mt-0.5 h-4 w-4 shrink-0"
          />
          <span>
            Keep me informed about seasonal Élaris stay offers and private invitations. (Optional)
          </span>
        </label>
      </div>

      {error && (
        <p className="rounded border border-[#E26D5C]/50 bg-[#E26D5C]/10 px-3.5 py-2.5 text-xs text-[#F2B5AC]" role="alert">
          {error}
        </p>
      )}

      <button type="submit" disabled={pending} className="elaris-btn-gold w-full">
        {pending ? <Loader2 size={16} className="animate-spin" /> : null}
        <span>{pending ? "Creating Guest Account…" : "Create Élaris Guest Account"}</span>
        {!pending && <ArrowRight size={16} />}
      </button>
    </form>
  );
}

function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

function getHashToken() {
  const hash = window.location.hash.replace(/^#/, "").trim();
  return hash.length >= 20 ? hash : "";
}

export function GuestPasswordResetForm() {
  const token = useSyncExternalStore(subscribeHash, getHashToken, () => "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleRequest(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch("/api/guest-auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request", email }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) setError(data.error ?? "Unable to process request.");
      else setSuccess(data.message ?? "If an account exists, reset instructions have been issued.");
    } finally {
      setPending(false);
    }
  }

  async function handleConfirm(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch("/api/guest-auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", token, password }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) setError(data.error ?? "Unable to update password.");
      else setSuccess(data.message ?? "Password updated. You can now sign in.");
    } finally {
      setPending(false);
    }
  }

  if (token) {
    return (
      <form onSubmit={handleConfirm} className="space-y-4">
        <div>
          <label htmlFor="reset-new-pw" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
            New Password
          </label>
          <input
            id="reset-new-pw"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="elaris-input"
          />
          <p className="text-[0.7rem] text-[#A89F8E] mt-1">8–128 characters, including at least one letter and one number.</p>
        </div>
        {error && <p className="text-xs text-[#F2B5AC]" role="alert">{error}</p>}
        {success && (
          <p className="rounded border border-[#5FB889]/40 bg-[#5FB889]/10 p-3 text-xs text-[#5FB889] flex items-center gap-2" role="status">
            <CheckCircle2 size={15} /> {success}
          </p>
        )}
        <button type="submit" disabled={pending} className="elaris-btn-gold w-full">
          {pending ? "Updating…" : "Set New Password"}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={handleRequest} className="space-y-4">
      <div>
        <label htmlFor="reset-email" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">
          Registered Guest Email
        </label>
        <input
          id="reset-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="elaris-input"
          placeholder="you@example.com"
        />
      </div>
      {error && <p className="text-xs text-[#F2B5AC]" role="alert">{error}</p>}
      {success && (
        <p className="rounded border border-[#5FB889]/40 bg-[#5FB889]/10 p-3 text-xs text-[#5FB889] flex items-center gap-2" role="status">
          <CheckCircle2 size={15} /> {success}
        </p>
      )}
      <button type="submit" disabled={pending} className="elaris-btn-gold w-full">
        {pending ? "Submitting…" : "Send Reset Link"}
      </button>
    </form>
  );
}
