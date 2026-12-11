"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ChevronDown, MapPin, Save, Tag } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { logFoundItem } from "@/app/actions";
import { ItemPhotoPicker, type SelectedPhoto } from "@/components/item-photo-picker";
import { StayTimes } from "@/components/stay-times";
import { Button } from "@/components/ui/button";
import {
  categories, isHotelDateTime,
  type Category, type Room, type Stay,
} from "@/lib/register";
import { allowsItemPhoto, hasPrivateIdentifiers, mentionsWalletContents, privateDetailsHint, requiresSecureStorage, secureStoragePattern } from "@/lib/item-safety";

type FieldName = "category" | "description" | "date" | "time" | "location" | "shelf" | "stay";
type FormErrors = Partial<Record<FieldName, string>>;

function FieldError({ name, message }: { name: FieldName; message?: string }) {
  return message ? <p id={`${name}-error`} className="field-error">{message}</p> : null;
}

export function LogItemForm({ rooms, stays }: { rooms: Room[]; stays: Stay[] }) {
  const router = useRouter();
  const saving = useRef(false);
  const submissionId = useRef<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [location, setLocation] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [stayChoice, setStayChoice] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [saveError, setSaveError] = useState("");
  const [photo, setPhoto] = useState<SelectedPhoto | null>(null);
  const [photoSaveError, setPhotoSaveError] = useState("");
  const roomStays = stays.filter((stay) => stay.room === location);
  const isRoom = rooms.some((room) => room.id === location);
  const secure = requiresSecureStorage(selectedCategory);

  function fieldState(name: FieldName, hintId?: string) {
    return {
      "aria-invalid": errors[name] ? true : undefined,
      "aria-describedby": [hintId, errors[name] && `${name}-error`].filter(Boolean).join(" ") || undefined,
    };
  }

  function clearError(event: FormEvent<HTMLFormElement>) {
    const field = (event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).name as FieldName;
    setErrors((current) => {
      if (field === "location") return { ...current, location: undefined, stay: undefined };
      return current[field] ? { ...current, [field]: undefined } : current;
    });
    setSaveError("");
  }

  async function save(form: HTMLFormElement, skipPhoto = false) {
    if (saving.current) return;

    const data = new FormData(form);
    const category = String(data.get("category") ?? "") as Category;
    const description = String(data.get("description") ?? "").trim();
    const date = String(data.get("date") ?? "");
    const time = String(data.get("time") ?? "");
    const shelf = String(data.get("shelf") ?? "").trim();
    const foundAt = `${date}T${time}`;
    const matchingStay = roomStays.find((stay) => stay.id === stayChoice);
    const issue: FormErrors = {};

    if (!categories.includes(category)) issue.category = "Choose a category.";
    if (!requiresSecureStorage(category) && !description) issue.description = "Describe the item.";
    if (hasPrivateIdentifiers(description)) issue.description = privateDetailsHint;
    if (category === "Wallet" && mentionsWalletContents(description)) issue.description = "Describe the wallet’s exterior only.";
    if (!isHotelDateTime(`${date}T00:00`)) {
      issue.date = "Enter a valid date found.";
    }
    if (!isHotelDateTime(`2000-01-01T${time}`)) issue.time = "Enter the time found.";
    if (!isRoom && location !== "lobby") issue.location = "Choose a room or the lobby.";
    if (!shelf) issue.shelf = "Enter the storage shelf.";
    if (requiresSecureStorage(category) && !secureStoragePattern.test(shelf)) issue.shelf = "Use a reference such as SAFE-A-2.";
    if (isRoom && !matchingStay && stayChoice !== "later") {
      issue.stay = "Choose a stay or select Match later.";
    }

    setErrors(issue);
    setSaveError("");
    const [firstError] = Object.keys(issue);
    if (firstError) {
      requestAnimationFrame(() => form.querySelector<HTMLElement>(`[name="${firstError}"]`)?.focus());
      return;
    }

    saving.current = true;
    setIsSaving(true);
    setPhotoSaveError("");

    const file = skipPhoto || !allowsItemPhoto(category) ? null : photo?.file;
    if (skipPhoto) setPhoto(null);
    submissionId.current ??= crypto.randomUUID();
    data.set("submissionId", submissionId.current);
    data.set("foundAt", foundAt);
    data.set("location", location);
    if (matchingStay) data.set("stayId", matchingStay.id);
    if (file) data.set("photo", file);

    try {
      const result = await logFoundItem(data);
      if (result.id) {
        router.push(`/items?saved=${result.id}`);
        return;
      }
      if (result.photoError) {
        setPhotoSaveError(result.photoError);
      } else {
        setSaveError(result.error ?? "The database couldn’t save the item. Try again.");
      }
    } catch {
      if (file) {
        setPhotoSaveError("The app couldn’t confirm the save. Retry with the photo or continue without it.");
      } else {
        setSaveError("The app couldn’t confirm the save. Your entries are still here. Try again.");
      }
    }
    saving.current = false;
    setIsSaving(false);
  }

  return (
    <form className="log-form" noValidate onChange={clearError} onSubmit={(event) => {
      event.preventDefault();
      void save(event.currentTarget);
    }}>
      <div className="form-columns">
        <section className="form-panel" aria-labelledby="item-heading">
          <div className="form-panel-header">
            <span className="section-icon"><Tag aria-hidden="true" size={19} strokeWidth={1.75} /></span>
            <h2 id="item-heading">Item details</h2>
          </div>
          <div className="fields">
            <div className="field">
              <label htmlFor="category">Category</label>
              <div className="select-wrap">
                <select id="category" name="category" value={selectedCategory} onChange={event => {
                  const next = event.target.value;
                  setSelectedCategory(next);
                  if (!allowsItemPhoto(next)) {
                    setPhoto(null);
                    setPhotoSaveError("");
                  }
                }} required {...fieldState("category")}>
                  <option value="" disabled>Choose a category</option>
                  {categories.map((category) => <option key={category}>{category}</option>)}
                </select>
                <ChevronDown aria-hidden="true" size={16} />
              </div>
              <FieldError name="category" message={errors.category} />
            </div>
            {!secure && <div className="field" key={selectedCategory === "Wallet" ? "wallet" : "regular"}>
              <label htmlFor="description">{selectedCategory === "Wallet" ? "Exterior description only" : "Description"}</label>
              <textarea
                id="description" name="description" rows={4} required maxLength={1000}
                placeholder={selectedCategory === "Wallet" ? "e.g. Brown leather with a scuffed corner" : "e.g. White USB-C charger with a blue strip"}
                {...fieldState("description")}
              />
              <FieldError name="description" message={errors.description} />
            </div>}
            {!secure && (
              <details className="optional-attrs">
                <summary>Optional matching attributes (improves AI accuracy)</summary>
                <div className="optional-attrs-grid">
                  <div className="field">
                    <label htmlFor="brand">Brand</label>
                    <input id="brand" name="brand" maxLength={80} placeholder="e.g. Anker, Apple, Seiko" />
                  </div>
                  <div className="field">
                    <label htmlFor="model">Model</label>
                    <input id="model" name="model" maxLength={80} placeholder="e.g. USB-C 30W, iPhone 15" />
                  </div>
                  <div className="field">
                    <label htmlFor="color">Color</label>
                    <input id="color" name="color" maxLength={60} placeholder="e.g. White, Matte black" />
                  </div>
                  <div className="field">
                    <label htmlFor="material">Material</label>
                    <input id="material" name="material" maxLength={60} placeholder="e.g. Leather, Silicone, Metal" />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="distinguishingFeatures">Distinguishing mark or feature</label>
                  <input
                    id="distinguishingFeatures"
                    name="distinguishingFeatures"
                    maxLength={400}
                    placeholder="e.g. Blue strip near plug, star sticker on case"
                  />
                </div>
              </details>
            )}
            <p className="field-hint">{privateDetailsHint}</p>
            <fieldset className="stay-fieldset">
              <legend>Release flags</legend>
              <label><input type="checkbox" name="highValue" /> High-value</label><br />
              <label><input type="checkbox" name="sensitive" /> Sensitive</label>
              {secure && <p className="field-hint">This category always requires manager approval.</p>}
            </fieldset>
            <div className="date-time-fields">
              <div className="field">
                <label htmlFor="date">Date found</label>
                <input id="date" name="date" type="date" required {...fieldState("date", "found-time-hint")} />
                <FieldError name="date" message={errors.date} />
              </div>
              <div className="field">
                <label htmlFor="time">Time found</label>
                <input id="time" name="time" type="time" required {...fieldState("time", "found-time-hint")} />
                <FieldError name="time" message={errors.time} />
              </div>
            </div>
            <p className="field-hint" id="found-time-hint">Use the hotel’s local date and time.</p>
            {allowsItemPhoto(selectedCategory) ? <ItemPhotoPicker
              photo={photo} disabled={isSaving}
              onChange={(selection) => {
                setPhoto(selection);
                setPhotoSaveError("");
              }}
            /> : <p className="field-hint">Photo uploads are disabled for this category.</p>}
          </div>
        </section>

        <section className="form-panel" aria-labelledby="location-heading">
          <div className="form-panel-header">
            <span className="section-icon"><MapPin aria-hidden="true" size={19} strokeWidth={1.75} /></span>
            <h2 id="location-heading">Location &amp; storage</h2>
          </div>
          <div className="fields">
            <div className="field">
              <label htmlFor="location">Found at</label>
              <div className="select-wrap">
                <select
                  id="location" name="location" value={location} required {...fieldState("location")}
                  onChange={(event) => {
                    setLocation(event.target.value);
                    setStayChoice("");
                  }}
                >
                  <option value="" disabled>Choose a location</option>
                  <optgroup label="Guest rooms">
                    {rooms.map((room) => <option key={room.id} value={room.id}>{room.label}</option>)}
                  </optgroup>
                  <optgroup label="Shared areas"><option value="lobby">Lobby</option></optgroup>
                </select>
                <ChevronDown aria-hidden="true" size={16} />
              </div>
              <FieldError name="location" message={errors.location} />
            </div>
            <div className="field">
              <label htmlFor="shelf">{secure ? "Secure storage reference" : "Storage shelf"}</label>
              <input
                id="shelf" name="shelf" type="text" placeholder={secure ? "e.g. SAFE-A-2" : "e.g. Cupboard A, Shelf 2"}
                required maxLength={120} {...fieldState("shelf")}
              />
              <FieldError name="shelf" message={errors.shelf} />
            </div>
            {isRoom && (
              <fieldset className="stay-fieldset" {...fieldState("stay", "stay-hint")}>
                <legend>Link a guest stay</legend>
                <p id="stay-hint" className="field-hint">Check the stay dates before choosing a guest.</p>
                {roomStays.map((stay) => (
                  <label className="stay-option" key={stay.id}>
                    <input
                      type="radio" name="stay" value={stay.id} required
                      checked={stayChoice === stay.id} onChange={() => setStayChoice(stay.id)}
                      {...fieldState("stay")}
                    />
                    <span className="stay-option-copy"><strong>{stay.guest}</strong><StayTimes stay={stay} /></span>
                  </label>
                ))}
                <label className="stay-option">
                  <input
                    type="radio" name="stay" value="later" required
                    checked={stayChoice === "later"} onChange={() => setStayChoice("later")}
                    {...fieldState("stay")}
                  />
                  <span className="stay-option-copy"><strong>Match later</strong></span>
                </label>
                <FieldError name="stay" message={errors.stay} />
              </fieldset>
            )}
            {location === "lobby" && (
              <p className="shared-location-note" role="status">
                <Archive aria-hidden="true" size={16} /> The lobby item will be saved with no known guest.
              </p>
            )}
          </div>
        </section>
      </div>

      {saveError && <p className="save-error" role="alert">{saveError}</p>}
      {photoSaveError && <p className="database-notice photo-save-error" role="alert">{photoSaveError}</p>}
      <div className="form-actions">
        <Button asChild variant="outline"><Link href="/items">Cancel</Link></Button>
        {photoSaveError && photo && (
          <Button type="button" variant="outline" disabled={isSaving} onClick={(event) => {
            if (event.currentTarget.form) void save(event.currentTarget.form, true);
          }}>
            Save without photo
          </Button>
        )}
        <Button type="submit" disabled={isSaving}>
          <Save aria-hidden="true" />{isSaving ? "Saving…" : photoSaveError ? "Retry with photo" : "Save item"}
        </Button>
      </div>
    </form>
  );
}
