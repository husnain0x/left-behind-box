"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
  Archive,
  Box,
  ChevronRight,
  CircleCheck,
  Database,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
} from "lucide-react";

import { archiveOrDeleteFoundItem, updateFoundItem } from "@/app/actions";
import { LegacyImport } from "@/components/legacy-import";
import { ItemClaim, type ClaimDetails } from "@/components/item-claim";
import { ClaimTimeline } from "@/components/claim-review";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { categories, formatDate, formatTime, type RegisterItem } from "@/lib/register";
import { deadlineStatus, hotelDate, timeHeld } from "@/lib/custody";
import { privateDetailsHint, requiresSecureStorage } from "@/lib/item-safety";

const PAGE_SIZE = 10;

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

function ItemRow({
  item,
  canReviewClaims,
  canEdit,
  canArchive,
  initiallyOpen,
}: {
  item: RegisterItem;
  canReviewClaims: boolean;
  canEdit: boolean;
  canArchive: boolean;
  initiallyOpen: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(initiallyOpen);
  const [claim, setClaim] = useState<ClaimDetails>();
  const [editing, setEditing] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; error?: boolean }>();

  const { stay, locationName: location } = item;
  const foundDate = formatDate(item.foundAt);
  const foundTime = formatTime(item.foundAt);
  const isClosed = Boolean(item.custodyEndedAt || item.donatedAt || item.archivedAt);

  async function saveEdits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setActionMsg(undefined);
    try {
      const result = await updateFoundItem(item.id, new FormData(event.currentTarget));
      if (result.error) {
        setActionMsg({ text: result.error, error: true });
      } else {
        setEditing(false);
        setActionMsg({ text: "Item updated." });
        router.refresh();
      }
    } catch {
      setActionMsg({ text: "Could not save item changes. Try again.", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function removeItem() {
    if (busy) return;
    setBusy(true);
    setActionMsg(undefined);
    try {
      const result = await archiveOrDeleteFoundItem(item.id);
      if (result.error) {
        setActionMsg({ text: result.error, error: true });
      } else {
        setConfirmingRemove(false);
        setOpen(false);
        router.refresh();
      }
    } catch {
      setActionMsg({ text: "Could not remove this item. Try again.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setClaim(undefined);
            setEditing(false);
            setConfirmingRemove(false);
            setActionMsg(undefined);
          }
        }}
      >
        <DialogTrigger asChild>
          <button type="button" className="register-grid item-row">
            <span className="item-id">
              <span className="sr-only">Open item </span>{item.id}
              {(item.highValue || item.sensitive) && (
                <span className="row-badge">{item.sensitive ? "Sensitive" : "High-value"}</span>
              )}
              {item.custodyMethod && <span className="row-badge tone-returned">Returned</span>}
              {item.donatedAt && <span className="row-badge tone-muted">Donated</span>}
              {item.archivedAt && <span className="row-badge tone-muted">Archived</span>}
            </span>
            <span className="item-category">
              <span className="mobile-field">Category</span>
              {item.category}
              {item.color && <small className="row-submeta">{item.color}{item.brand ? ` · ${item.brand}` : ""}</small>}
            </span>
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

          <div className="dialog-quick-actions">
            <Link className="back-link" href={`/items/${item.id}/label`}>Print QR label</Link>
            {canEdit && !isClosed && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditing((v) => !v);
                  setConfirmingRemove(false);
                  setActionMsg(undefined);
                }}
              >
                <Pencil aria-hidden="true" size={15} />{editing ? "Cancel edit" : "Edit item"}
              </Button>
            )}
            {canArchive && !item.archivedAt && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setConfirmingRemove((v) => !v);
                  setEditing(false);
                  setActionMsg(undefined);
                }}
              >
                <Trash2 aria-hidden="true" size={15} />Archive / Delete
              </Button>
            )}
          </div>

          {actionMsg && (
            <p className={actionMsg.error ? "field-error" : "stay-form-success"} role={actionMsg.error ? "alert" : "status"}>
              {actionMsg.text}
            </p>
          )}

          {confirmingRemove && (
            <div className="confirm-danger-box" role="alertdialog" aria-label={`Confirm removal of ${item.id}`}>
              <p>
                <strong>Remove {item.id}?</strong> Items with claim, handover, or AI audit history are archived
                to preserve retention records; unlinked items are permanently deleted.
              </p>
              <div className="review-buttons">
                <Button type="button" disabled={busy} onClick={() => void removeItem()}>
                  {busy ? "Processing…" : "Confirm remove"}
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmingRemove(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {editing && (
            <form className="edit-item-form" onSubmit={saveEdits}>
              <h3>Edit found item</h3>
              <div className="detail-pair">
                <label className="field">
                  Category
                  <select name="category" defaultValue={item.category} required>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Storage shelf
                  <input name="shelf" defaultValue={item.shelf} maxLength={120} required />
                </label>
              </div>
              {!requiresSecureStorage(item.category) && (
                <>
                  <label className="field">
                    Description
                    <textarea name="description" defaultValue={item.description} rows={3} maxLength={1000} required />
                  </label>
                  <div className="detail-pair">
                    <label className="field">Brand<input name="brand" defaultValue={item.brand ?? ""} maxLength={80} /></label>
                    <label className="field">Model<input name="model" defaultValue={item.model ?? ""} maxLength={80} /></label>
                  </div>
                  <div className="detail-pair">
                    <label className="field">Color<input name="color" defaultValue={item.color ?? ""} maxLength={60} /></label>
                    <label className="field">Material<input name="material" defaultValue={item.material ?? ""} maxLength={60} /></label>
                  </div>
                  <label className="field">
                    Distinguishing features
                    <input name="distinguishingFeatures" defaultValue={item.distinguishingFeatures ?? ""} maxLength={400} />
                  </label>
                </>
              )}
              <p className="field-hint">{privateDetailsHint}</p>
              <div className="review-buttons">
                <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            </form>
          )}

          {(item.hasPhoto || canReviewClaims) && (
            <div className={canReviewClaims ? "claim-detail-grid" : "claim-detail"}>
              {item.hasPhoto && <dl><ItemPhoto id={item.id} /></dl>}
              {!item.hasPhoto && canReviewClaims && (
                <dl className="claim-comparison">
                  <div><dt>Recorded description</dt><dd className="item-description">{item.description}</dd></div>
                  <div><dt>Storage shelf</dt><dd>{item.shelf}</dd></div>
                </dl>
              )}
              {canReviewClaims && <dl><ItemClaim itemId={item.id} data={claim} setData={setClaim} /></dl>}
            </div>
          )}

          <dl className="detail-list">
            {(item.brand || item.model || item.color || item.material || item.distinguishingFeatures) && (
              <div>
                <dt>Structured attributes (used by AI matching)</dt>
                <dd className="attr-chip-list">
                  {item.brand && <span className="attr-chip">Brand: {item.brand}</span>}
                  {item.model && <span className="attr-chip">Model: {item.model}</span>}
                  {item.color && <span className="attr-chip">Color: {item.color}</span>}
                  {item.material && <span className="attr-chip">Material: {item.material}</span>}
                  {item.distinguishingFeatures && <span className="attr-chip">Mark: {item.distinguishingFeatures}</span>}
                </dd>
              </div>
            )}
            {item.donatedAt && <div><dt>Custody status</dt><dd><strong>Donated</strong> · {hotelDate(item.donatedAt)}</dd></div>}
            {item.archivedAt && <div><dt>Archive status</dt><dd><strong>Archived</strong> · {hotelDate(item.archivedAt)}</dd></div>}
            {!canReviewClaims && item.custodyMethod && <div><dt>Custody status</dt><dd>{item.custodyMethod === "shipment" ? "Shipped" : "Picked up"}</dd></div>}
            <div><dt>{item.custodyEndedAt ? "Time held by hotel" : "Item age"}</dt>
              <dd>{timeHeld(item.foundInstant, item.custodyEndedAt ?? item.asOf)}</dd></div>
            {!item.custodyEndedAt && !item.activeClaim && <div><dt>Hold deadline</dt><dd>{hotelDate(item.holdUntil)} · {deadlineStatus(item.holdUntil, item.asOf)}</dd></div>}
            {!canReviewClaims && !item.custodyEndedAt && item.pickupDeadline && <div><dt>Pickup deadline</dt><dd>{hotelDate(item.pickupDeadline)} · {deadlineStatus(item.pickupDeadline, item.asOf)}</dd></div>}
            {item.legacyId && <div><dt>Part 1 ID</dt><dd>{item.legacyId}</dd></div>}
            {(item.hasPhoto || !canReviewClaims) && (
              <div>
                <dt>Description</dt>
                <dd className="item-description">{item.description}</dd>
              </div>
            )}
            <div className="detail-pair">
              <div><dt>Found at</dt><dd>{location}</dd></div>
              <div>
                <dt>Date and time found</dt>
                <dd><time dateTime={item.foundAt}>{foundDate} · {foundTime}</time></dd>
              </div>
            </div>
            {(item.hasPhoto || !canReviewClaims) && (
              <div className="detail-shelf">
                <dt>Storage shelf</dt>
                <dd className="shelf-text"><Archive aria-hidden="true" size={17} />{item.shelf}</dd>
              </div>
            )}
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

export function FoundRegister({
  items,
  savedId,
  openId,
  initialQuery = "",
  initialCategory = "",
  initialStatus = "all",
  error,
  canImport,
  canReviewClaims,
  canEdit,
  canArchive,
}: {
  items: RegisterItem[] | null;
  savedId?: string;
  openId?: string;
  initialQuery?: string;
  initialCategory?: string;
  initialStatus?: string;
  error?: string;
  canImport: boolean;
  canReviewClaims: boolean;
  canEdit: boolean;
  canArchive: boolean;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [categoryFilter, setCategoryFilter] = useState(initialCategory);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(1);

  const savedItem = items?.find(({ id }) => id === savedId);

  const filteredItems = useMemo(() => {
    if (!items) return null;
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter && item.category !== categoryFilter) return false;
      if (statusFilter === "in_custody" && (item.donatedAt || item.custodyMethod || item.archivedAt)) return false;
      if (statusFilter === "returned" && !item.custodyMethod) return false;
      if (statusFilter === "donated" && !item.donatedAt) return false;
      if (statusFilter === "flagged" && !item.highValue && !item.sensitive) return false;
      if (q) {
        const hay = [
          item.id, item.category, item.description, item.locationName, item.shelf,
          item.brand ?? "", item.model ?? "", item.color ?? "", item.distinguishingFeatures ?? "",
        ].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, query, categoryFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil((filteredItems?.length ?? 0) / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    if (!filteredItems) return null;
    // Always keep openId visible if deep-linked via QR or notification.
    if (openId) {
      const idx = filteredItems.findIndex((i) => i.id === openId);
      if (idx >= 0) {
        const start = Math.floor(idx / PAGE_SIZE) * PAGE_SIZE;
        return filteredItems.slice(start, start + PAGE_SIZE);
      }
    }
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredItems.slice(start, start + PAGE_SIZE);
  }, [filteredItems, currentPage, openId]);

  return (
    <main className="shell page">
      <section className="register-hero" aria-labelledby="register-title">
        <div className="hero-pattern" aria-hidden="true"><span /><span /><span /></div>
        <div className="hero-copy">
          <p className="eyebrow hero-eyebrow"><span /> Lost property</p>
          <h1 id="register-title">Found items</h1>
          <p className="hero-description">Search, log, edit, print QR labels, and manage guest claims for found items.</p>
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
          {filteredItems && (
            <span className="item-count">
              {filteredItems.length} {filteredItems.length === 1 ? "item" : "items"}
            </span>
          )}
        </div>

        <div className="filter-toolbar" role="search" aria-label="Filter found items">
          <label className="search-input-wrap">
            <Search aria-hidden="true" size={16} />
            <input
              type="search"
              placeholder="Search ID, description, color, brand, shelf…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              aria-label="Search found items"
            />
          </label>
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All active items</option>
            <option value="in_custody">In custody</option>
            <option value="flagged">High-value / Sensitive</option>
            <option value="returned">Returned to guest</option>
            <option value="donated">Donated</option>
          </select>
        </div>

        <div className="register-grid register-columns" aria-hidden="true">
          <span>Item ID</span><span>Category</span><span>Found at</span>
          <span>Storage shelf</span><span>Date found</span><span />
        </div>
        {items === null ? (
          <p className="register-notice error-text" role="alert">
            {error}
          </p>
        ) : pagedItems && pagedItems.length > 0 ? (
          <>
            <ul className="item-list" aria-label="Found items">
              {pagedItems.map((item) => (
                <ItemRow
                  key={`${item.id}:${item.id === openId}`}
                  item={item}
                  canReviewClaims={canReviewClaims}
                  canEdit={canEdit}
                  canArchive={canArchive}
                  initiallyOpen={item.id === openId}
                />
              ))}
            </ul>
            {totalPages > 1 && (
              <nav className="pagination-bar" aria-label="Found items pagination">
                <Button
                  type="button"
                  variant="outline"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span>Page {currentPage} of {totalPages}</span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </nav>
            )}
          </>
        ) : items.length > 0 ? (
          <div className="empty-state">
            <span className="empty-icon"><Search aria-hidden="true" size={26} strokeWidth={1.5} /></span>
            <h3>No matching items</h3>
            <p>Try clearing your search or changing the category and status filters.</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setQuery("");
                setCategoryFilter("");
                setStatusFilter("all");
                setPage(1);
              }}
            >
              Reset filters
            </Button>
          </div>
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
      {items !== null && (
        <p className="storage-note">
          <Database aria-hidden="true" size={16} strokeWidth={1.8} />
          This register is persisted in Neon PostgreSQL and isolated to your workspace.
        </p>
      )}
      {canImport && <LegacyImport databaseReady={items !== null} />}
    </main>
  );
}
