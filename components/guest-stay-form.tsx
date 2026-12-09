"use client";

import { ChevronDown, CircleCheck, Plus, UserRoundPlus } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { addGuestStay } from "@/app/actions";
import { Button } from "@/components/ui/button";
import type { Room } from "@/lib/register";

export function GuestStayForm({ rooms }: { rooms: Room[] }) {
  const [notice, setNotice] = useState<{ message: string; error?: boolean; field?: string }>();
  const [pending, setPending] = useState(false);
  const saving = useRef(false);

  function fieldState(field: string, hint?: string) {
    const invalid = notice?.field === field;
    return {
      "aria-invalid": invalid || undefined,
      "aria-describedby": [hint, invalid && "stay-form-notice"].filter(Boolean).join(" ") || undefined,
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    saving.current = true;
    setPending(true);
    setNotice(undefined);
    try {
      const result = await addGuestStay(data);
      if (result.guest) {
        form.reset();
        setNotice({ message: `Stay added for ${result.guest}.` });
      } else {
        setNotice({ message: result.error ?? "The stay couldn’t be saved.", error: true, field: result.field });
        if (result.field) {
          const invalid = form.elements.namedItem(result.field);
          if (invalid instanceof HTMLElement) requestAnimationFrame(() => invalid.focus());
        }
      }
    } catch {
      setNotice({ message: "The database couldn’t save the stay. Your entries are still here. Try again.", error: true });
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return (
    <section className="form-panel" aria-labelledby="add-stay-heading">
      <div className="form-panel-header">
        <span className="section-icon"><UserRoundPlus aria-hidden="true" size={19} strokeWidth={1.75} /></span>
        <h2 id="add-stay-heading">Add a stay</h2>
      </div>
      <form
        className="fields"
        noValidate
        onSubmit={handleSubmit}
        onChange={() => {
          if (notice?.error) setNotice(undefined);
        }}
      >
        <div className="field">
          <label htmlFor="guest-name">Guest name</label>
          <input id="guest-name" name="guest" placeholder="e.g. Sana Malik" maxLength={120} required {...fieldState("guest")} />
        </div>
        <div className="field">
          <label htmlFor="guest-email">Guest email</label>
          <input id="guest-email" name="email" type="email" placeholder="e.g. sana@example.com" maxLength={254} required {...fieldState("email")} />
        </div>
        <div className="field">
          <label htmlFor="stay-room">Room</label>
          <div className="select-wrap">
            <select id="stay-room" name="room" defaultValue="" required {...fieldState("room")}>
              <option value="" disabled>Choose a room</option>
              {rooms.map((room) => <option key={room.id} value={room.id}>{room.label}</option>)}
            </select>
            <ChevronDown aria-hidden="true" size={16} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="check-in">Check-in</label>
          <input id="check-in" name="checkIn" type="datetime-local" required {...fieldState("checkIn", "stay-time-hint")} />
        </div>
        <div className="field">
          <label htmlFor="checkout">Checkout</label>
          <input id="checkout" name="checkout" type="datetime-local" required {...fieldState("checkout", "stay-time-hint")} />
        </div>
        <p className="field-hint stay-time-hint" id="stay-time-hint">Use the hotel’s local date and time.</p>
        {notice && (
          <div id="stay-form-notice" className={notice.error ? "stay-form-error" : "stay-form-success"} role={notice.error ? "alert" : "status"}>
            {!notice.error && <CircleCheck aria-hidden="true" size={18} />}
            <p>{notice.message}</p>
          </div>
        )}
        <Button type="submit" className="stay-submit" disabled={pending}>
          <Plus aria-hidden="true" />{pending ? "Saving…" : "Add stay"}
        </Button>
      </form>
    </section>
  );
}
