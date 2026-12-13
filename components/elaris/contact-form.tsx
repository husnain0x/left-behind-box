"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";

export function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sentMessage, setSentMessage] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    setSentMessage("");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, subject, message }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not send inquiry.");
        return;
      }
      setSentMessage(data.message ?? "Your concierge message has been received.");
      setName("");
      setEmail("");
      setSubject("");
      setMessage("");
    } catch {
      setError("Network error while contacting concierge.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="elaris-card border-[#D4AF37]/30 p-7 sm:p-8 space-y-5">
      <h2 className="elaris-serif text-3xl text-[#F8F4E9]">Message Élaris Concierge</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-name" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">Full Name</label>
          <input id="contact-name" value={name} onChange={(e) => setName(e.target.value)} required className="elaris-input" placeholder="Your name" />
        </div>
        <div>
          <label htmlFor="contact-email" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">Email Address</label>
          <input id="contact-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="elaris-input" placeholder="you@example.com" />
        </div>
      </div>
      <div>
        <label htmlFor="contact-subject" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">Subject</label>
        <input id="contact-subject" value={subject} onChange={(e) => setSubject(e.target.value)} required className="elaris-input" placeholder="Suite preferences, group stay, accessibility request…" />
      </div>
      <div>
        <label htmlFor="contact-msg" className="block text-xs uppercase tracking-[0.16em] text-[#C9A96E] mb-1.5">Message</label>
        <textarea id="contact-msg" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} required className="elaris-textarea" placeholder="How may we tailor your stay?" />
      </div>

      {error && <p className="text-xs text-[#F2B5AC]" role="alert">{error}</p>}
      {sentMessage && (
        <p className="rounded border border-[#5FB889]/40 bg-[#5FB889]/10 p-3.5 text-xs text-[#5FB889] flex items-center gap-2" role="status">
          <CheckCircle2 size={15} /> {sentMessage}
        </p>
      )}

      <button type="submit" disabled={pending} className="elaris-btn-gold">
        {pending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        <span>{pending ? "Sending…" : "Send Inquiry"}</span>
      </button>
    </form>
  );
}
