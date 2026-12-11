"use client";

import { ArrowRight } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

export function RegisterForm() {
  const [notice, setNotice] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const name = String(fields.get("name") ?? "").trim();
    const email = String(fields.get("email") ?? "").trim();
    const password = String(fields.get("password") ?? "");
    const confirmPassword = String(fields.get("confirmPassword") ?? "");

    const localErrors: Record<string, string> = {};
    if (name.length < 2) localErrors.name = "Enter your name (at least 2 characters).";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) localErrors.email = "Enter a valid email address.";
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      localErrors.password = "Use at least 8 characters with both letters and numbers.";
    }
    if (password !== confirmPassword) {
      localErrors.confirmPassword = "Passwords do not match.";
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      setNotice("Please fix the highlighted fields below.");
      return;
    }

    submitting.current = true;
    setPending(true);
    setNotice("");
    setFieldErrors({});

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        fieldErrors?: Record<string, string>;
        signedIn?: boolean;
      };
      if (response.ok) {
        window.location.replace(data.signedIn ? "/dashboard" : "/login");
        return;
      }
      if (data.fieldErrors) setFieldErrors(data.fieldErrors);
      setNotice(data.error ?? "Account registration couldn’t be completed. Try again.");
    } catch {
      setNotice("Could not reach the server. Please try again.");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <form className="fields login-form" method="post" noValidate onSubmit={handleSubmit}>
      <div className="field">
        <label htmlFor="register-name">Full name</label>
        <input
          id="register-name"
          name="name"
          type="text"
          autoComplete="name"
          maxLength={80}
          placeholder="e.g. Ayesha Siddiqui"
          required
          aria-invalid={fieldErrors.name ? true : undefined}
        />
        {fieldErrors.name && <p className="field-error">{fieldErrors.name}</p>}
      </div>
      <div className="field">
        <label htmlFor="register-email">Email address</label>
        <input
          id="register-email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          placeholder="you@example.com"
          required
          aria-invalid={fieldErrors.email ? true : undefined}
        />
        {fieldErrors.email && <p className="field-error">{fieldErrors.email}</p>}
      </div>
      <div className="field">
        <label htmlFor="register-password">Password</label>
        <input
          id="register-password"
          name="password"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          required
          aria-invalid={fieldErrors.password ? true : undefined}
        />
        <p className="field-hint">At least 8 characters, including at least one letter and one number.</p>
        {fieldErrors.password && <p className="field-error">{fieldErrors.password}</p>}
      </div>
      <div className="field">
        <label htmlFor="register-confirm">Confirm password</label>
        <input
          id="register-confirm"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          required
          aria-invalid={fieldErrors.confirmPassword ? true : undefined}
        />
        {fieldErrors.confirmPassword && <p className="field-error">{fieldErrors.confirmPassword}</p>}
      </div>
      <p className="shared-location-note">
        New accounts open a private, isolated evaluator workspace pre-loaded with fictional hotel sample items so you can test every feature without accessing live hotel records.
      </p>
      {notice && <p className="stay-form-error" role="alert">{notice}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? "Creating workspace…" : "Create account"}<ArrowRight aria-hidden="true" />
      </Button>
    </form>
  );
}
