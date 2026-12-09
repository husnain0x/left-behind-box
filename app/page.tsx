import type { Metadata } from "next";

import { FoundRegister } from "@/components/found-register";
import { databaseReadMessage, listFoundItems } from "@/lib/database";
import { canImportPartOne, canManageStays } from "@/lib/staff-roles";
import { requireStaff } from "@/lib/staff-session";

export const metadata: Metadata = { title: "Found items" };
export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string | string[]; item?: string }>;
}) {
  const staff = await requireStaff();
  const { saved, item } = await searchParams;
  const result = await listFoundItems().then(
    (items) => ({ items }),
    (error: unknown) => ({ items: null, error: databaseReadMessage(error) }),
  );
  return <FoundRegister {...result} openId={item} savedId={typeof saved === "string" ? saved : undefined} canImport={canImportPartOne(staff.role)} canReviewClaims={canManageStays(staff.role)} />;
}
