import type { Metadata } from "next";

import { FoundRegister } from "@/components/found-register";
import { databaseReadMessage, listFoundItems } from "@/lib/database";
import {
  canArchiveOrDeleteItems,
  canEditItems,
  canImportPartOne,
  canManageStays,
} from "@/lib/staff-roles";
import { requireStaff } from "@/lib/staff-session";

export const metadata: Metadata = { title: "Found items" };
export const dynamic = "force-dynamic";

export default async function FoundItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string | string[]; item?: string; status?: string; q?: string; category?: string }>;
}) {
  const staff = await requireStaff();
  const { saved, item, status, q, category } = await searchParams;
  const result = await listFoundItems(staff.workspaceId, { includeArchived: status === "archived" }).then(
    (items) => ({ items }),
    (error: unknown) => ({ items: null, error: databaseReadMessage(error) }),
  );
  return (
    <FoundRegister
      {...result}
      openId={item}
      savedId={typeof saved === "string" ? saved : undefined}
      initialQuery={q ?? ""}
      initialCategory={category ?? ""}
      initialStatus={status ?? "all"}
      canImport={canImportPartOne(staff.role)}
      canReviewClaims={canManageStays(staff.role)}
      canEdit={canEditItems(staff.role)}
      canArchive={canArchiveOrDeleteItems(staff.role)}
    />
  );
}
