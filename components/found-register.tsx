"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
  Archive, Box, ChevronRight, CircleCheck, Database, ExternalLink, Plus, Tag,
} from "lucide-react";

import { LegacyImport } from "@/components/legacy-import";
import { ItemClaim, type ClaimDetails } from "@/components/item-claim";
import { ClaimTimeline } from "@/components/claim-review";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { formatDate, formatTime, type RegisterItem } from "@/lib/register";
import { deadlineStatus, hotelDate, timeHeld } from "@/lib/custody";

function ItemPhoto({ id }: { id: string }) {
  const [unavailable, setUnavailable] = useState(false);
  const photoUrl = `/api/items/${id}/photo`;

  return (
    <div className="detail-photo">
      <dt>Item photo</dt>
      <dd>
        {unavailable ? <p className="field-hint">The photo couldn’t load. Reopen the item to try again.</p> : (
          <Image
            unoptimized src={photoUrl} alt="Photo of the found item" width={1600} height={1200}
            onError={() => setUnavailable(true)}
          />
        )}
        <a href={photoUrl} target="_blank" rel="noreferrer">
          Open photo <ExternalLink aria-hidden="true" size={14} />
        </a>
      </dd>
    </div>
  );
}

function ItemRow({ item, canReviewClaims, initiallyOpen }: { item: RegisterItem; canReviewClaims: boolean; initiallyOpen: boolean }) {
  const [claim, setClaim] = useState<ClaimDetails>();
  const { stay, locationName: location } = item;
  const foundDate = formatDate(item.foundAt);
  const foundTime = formatTime(item.foundAt);

  return (
    <li>
      <Dialog defaultOpen={initiallyOpen} onOpenChange={(open) => { if (!open) setClaim(undefined); }}>
        <DialogTrigger asChild>
          <button type="button" className="register-grid item-row">
            <span className="item-id">
              <span className="sr-only">Open item </span>{item.id}
            </span>
            <span className="item-category"><span className="mobile-field">Category</span>{item.category}</span>
            <span className="item-location"><span className="mobile-field">Found at</span>{location}</span>
            <span className="item-shelf">
              <span className="mobile-field">Storage shelf</span>
              <span className="shelf-text"><Archive aria-hidden="true" size={16} />{item.shelf}</span>
            </span>
            <span className="item-date">
              <span className="mobile-field">Date found</span>
              <time dateTime={item.foundAt}>{foundDate}</time>
            </span>
            <ChevronRight className="item-arrow" aria-hidden="true" size={18} />
          </button>
        </DialogTrigger>
        <DialogContent className={canReviewClaims ? "claim-item-dialog" : undefined}>
          <p className="eyebrow dialog-eyebrow"><Tag aria-hidden="true" size={15} /> Item details</p>
          <DialogTitle className="dialog-title">{item.id}</DialogTitle>
          <DialogDescription className="dialog-subtitle">{item.category}</DialogDescription>
          <Link className="back-link" href={`/items/${item.id}/label`}>Print QR label</Link>
          {(item.hasPhoto || canReviewClaims) && (
              <div className={canReviewClaims ? "claim-detail-grid" : "claim-detail"}>
              {item.hasPhoto && <dl><ItemPhoto id={item.id} /></dl>}
                {!item.hasPhoto && canReviewClaims && <dl className="claim-comparison">
                  <div><dt>Recorded description</dt><dd className="item-description">{item.description}</dd></div>
                  <div><dt>Storage shelf</dt><dd>{item.shelf}</dd></div>
                </dl>}
                {canReviewClaims && <dl><ItemClaim itemId={item.id} data={claim} setData={setClaim} /></dl>}
            </div>
          )}
          <dl className="detail-list">
            {item.donatedAt && <div><dt>Custody status</dt><dd><strong>Donated</strong> · {hotelDate(item.donatedAt)}</dd></div>}
            {!canReviewClaims && item.custodyMethod && <div><dt>Custody status</dt><dd>{item.custodyMethod === "shipment" ? "Shipped" : "Picked up"}</dd></div>}
            <div><dt>{item.custodyEndedAt ? "Time held by hotel" : "Item age"}</dt>
              <dd>{timeHeld(item.foundInstant, item.custodyEndedAt ?? item.asOf)}</dd></div>
            {!item.custodyEndedAt && !item.activeClaim && <div><dt>Hold deadline</dt><dd>{hotelDate(item.holdUntil)} · {deadlineStatus(item.holdUntil, item.asOf)}</dd></div>}
            {!canReviewClaims && !item.custodyEndedAt && item.pickupDeadline && <div><dt>Pickup deadline</dt><dd>{hotelDate(item.pickupDeadline)} · {deadlineStatus(item.pickupDeadline, item.asOf)}</dd></div>}
            {item.legacyId && <div><dt>Part 1 ID</dt><dd>{item.legacyId}</dd></div>}
            {(item.hasPhoto || !canReviewClaims) && <div>
              <dt>Description</dt>
              <dd className="item-description">{item.description}</dd>
            </div>}
            <div className="detail-pair">
              <div><dt>Found at</dt><dd>{location}</dd></div>
              <div>
                <dt>Date and time found</dt>
                <dd><time dateTime={item.foundAt}>{foundDate} · {foundTime}</time></dd>
              </div>
            </div>
            {(item.hasPhoto || !canReviewClaims) && <div className="detail-shelf">
              <dt>Storage shelf</dt>
              <dd className="shelf-text"><Archive aria-hidden="true" size={17} />{item.shelf}</dd>
            </div>}
            <div>
              <dt>Linked stay</dt>
              {stay ? (
                <dd>
                  <strong>{stay.guest}</strong>
                  <span className="detail-stay-time">Check-in · {formatDate(stay.checkIn)}, {formatTime(stay.checkIn)}</span>
                  <span className="detail-stay-time">Checkout · {formatDate(stay.checkout)}, {formatTime(stay.checkout)}</span>
                </dd>
              ) : (
                <dd>{item.location === "lobby" ? "No known guest" : "Match later"}</dd>
              )}
            </div>
          </dl>
          {claim?.item && <ClaimTimeline data={claim} />}
        </DialogContent>
      </Dialog>
    </li>
  );
}

export function FoundRegister({ items, savedId, openId, error, canImport, canReviewClaims }: {
  items: RegisterItem[] | null;
  savedId?: string;
  openId?: string;
  error?: string;
  canImport: boolean;
  canReviewClaims: boolean;
}) {
  const savedItem = items?.find(({ id }) => id === savedId);

  return (
    <main className="shell page">
      <section className="register-hero" aria-labelledby="register-title">
        <div className="hero-pattern" aria-hidden="true"><span /><span /><span /></div>
        <div className="hero-copy">
          <p className="eyebrow hero-eyebrow"><span /> Lost property</p>
          <h1 id="register-title">Found items</h1>
          <p className="hero-description">Record what turns up and where it’s stored.</p>
        </div>
        <Button asChild variant="light" className="hero-action">
          <Link href="/log"><Plus aria-hidden="true" />Log an item</Link>
        </Button>
      </section>

      {savedItem && (
        <div className="save-confirmation" role="status">
          <CircleCheck aria-hidden="true" size={22} />
          <p><strong>Item logged.</strong> {savedItem.id} was saved to the register.</p>
        </div>
      )}

      <section className="register-panel" aria-labelledby="list-title">
        <div className="register-panel-header">
          <span className="section-icon"><Archive aria-hidden="true" size={20} strokeWidth={1.75} /></span>
          <h2 id="list-title">Item register</h2>
          {items && <span className="item-count">{items.length} {items.length === 1 ? "item" : "items"}</span>}
        </div>
        <div className="register-grid register-columns" aria-hidden="true">
          <span>Item ID</span><span>Category</span><span>Found at</span>
          <span>Storage shelf</span><span>Date found</span><span />
        </div>
        {items === null ? (
          <p className="register-notice error-text" role="alert">
            {error}
          </p>
        ) : items.length > 0 ? (
          <ul className="item-list" aria-label="Found items">
            {items.map((item) => <ItemRow key={`${item.id}:${item.id === openId}`} item={item} canReviewClaims={canReviewClaims} initiallyOpen={item.id === openId} />)}
          </ul>
        ) : (
          <div className="empty-state">
            <span className="empty-icon"><Box aria-hidden="true" size={28} strokeWidth={1.5} /></span>
            <h3>No items logged yet</h3>
            <p>Log your first item to record where it was found and which shelf it’s on.</p>
            <Button asChild variant="outline">
              <Link href="/log"><Plus aria-hidden="true" />Log your first item</Link>
            </Button>
          </div>
        )}
      </section>
      {items !== null && <p className="storage-note">
        <Database aria-hidden="true" size={16} strokeWidth={1.8} />
        This register is shared across browsers.
      </p>}
      {canImport && <LegacyImport databaseReady={items !== null} />}
    </main>
  );
}
