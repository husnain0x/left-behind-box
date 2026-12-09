"use client";

import { ArrowRight } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

export function LoginForm({ destination }: { destination: string }) {
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const passwordField = form.elements.namedItem("password") as HTMLInputElement;
    submitting.current = true;
    setPending(true);
    setNotice("");

    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(fields.get("email") ?? "").trim(),
          password: fields.get("password"),
          rememberMe: false,
        }),
      });
      if (response.ok) {
        window.location.replace(destination);
        return;
      }
      if (response.status === 429) {
        setNotice("Too many sign-in attempts. Wait a moment, then try again.");
      } else if (response.status >= 500) {
        setNotice("Staff sign-in is temporarily unavailable. Try again in a moment.");
      } else {
        setNotice("The email or password was incorrect.");
      }
    } catch {
      setNotice("The sign-in request couldn’t reach the server. Try again.");
    }

    passwordField.value = "";
    passwordField.focus();
    submitting.current = false;
    setPending(false);
  }

  return (
    <form className="fields login-form" method="post" onSubmit={signIn}>
      <div className="field">
        <label htmlFor="staff-email">Staff email</label>
        <input id="staff-email" name="email" type="email" autoComplete="username" maxLength={254} required />
      </div>
      <div className="field">
        <label htmlFor="staff-password">Password</label>
        <input id="staff-password" name="password" type="password" autoComplete="current-password" maxLength={128} required />
      </div>
      {notice && <p className="stay-form-error" role="alert">{notice}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}<ArrowRight aria-hidden="true" />
      </Button>
    </form>
  );
}
