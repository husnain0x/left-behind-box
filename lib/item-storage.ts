import type { FoundItem } from "@/lib/register";

const storageKey = "left-behind-box.register.v1";

interface Register {
  version: 1;
  nextNumber: number;
  items: FoundItem[];
}

export function getSnapshot() {
  try {
    return localStorage.getItem(storageKey) ?? "";
  } catch {
    return null;
  }
}

export function getServerSnapshot() {
  return undefined;
}

export function subscribe(onChange: () => void) {
  function handleStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) onChange();
  }

  window.addEventListener("storage", handleStorage);
  return () => window.removeEventListener("storage", handleStorage);
}

function readRegister(snapshot: string | null): Register {
  if (snapshot === "") return { version: 1, nextNumber: 1, items: [] };
  if (snapshot === null) throw new Error("Browser storage is unavailable.");

  const data = JSON.parse(snapshot) as Register | null;
  if (
    !data ||
    data.version !== 1 ||
    !Array.isArray(data.items) ||
    !Number.isSafeInteger(data.nextNumber) ||
    data.nextNumber < 1
  ) {
    throw new Error("The browser register could not be read.");
  }
  return data;
}

export function readItems(snapshot: string | null): FoundItem[] | null {
  try {
    return readRegister(snapshot).items;
  } catch {
    return null;
  }
}
