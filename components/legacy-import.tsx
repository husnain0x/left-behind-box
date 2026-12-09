"use client";

import { Archive } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { copyPartOneItems } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { getServerSnapshot, getSnapshot, readItems, subscribe } from "@/lib/item-storage";

export function LegacyImport({ databaseReady }: { databaseReady: boolean }) {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const items = useMemo(() => snapshot ? readItems(snapshot) : null, [snapshot]);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();

  if (!snapshot) return null;
  if (!items) {
    return <p className="shared-location-note" role="alert">The Part 1 records in this browser couldn’t be read. The original browser data is still stored.</p>;
  }
  if (!items.length) return null;

  async function copyItems() {
    if (!items || pending) return;
    setPending(true);
    setNotice(undefined);
    try {
      // Part 1 lists newest first. Copy the oldest first to keep the display order.
      const result = await copyPartOneItems([...items].reverse());
      if ("error" in result) {
        setNotice({ message: result.error ?? "The items couldn’t be copied.", error: true });
      } else {
        const existing = result.existing ? ` ${result.existing} already in the register.` : "";
        setNotice({ message: `${result.copied} copied.${existing}` });
      }
    } catch {
      setNotice({ message: "The items couldn’t be copied. Your browser records are still here.", error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <aside className="legacy-import" aria-labelledby="part-one-title">
      <div className="legacy-summary">
        <span className="section-icon"><Archive aria-hidden="true" size={19} /></span>
        <div>
          <h2 id="part-one-title">Part 1 browser records</h2>
          <p>{items.length} {items.length === 1 ? "item" : "items"} saved in this browser. {databaseReady ? "Copy them into the shared register and keep the originals here." : "Connect the database to copy them into the shared register."}</p>
        </div>
        <Button variant="outline" onClick={copyItems} disabled={!databaseReady || pending}>
          {pending ? "Copying…" : "Copy Part 1 items"}
        </Button>
      </div>
      {notice && <p className={notice.error ? "field-error" : "legacy-status"} role={notice.error ? "alert" : "status"}>{notice.message}</p>}
    </aside>
  );
}
