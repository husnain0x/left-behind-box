import { notFound, redirect } from "next/navigation";
import { itemIdPattern } from "@/lib/claims";
import { getStaff } from "@/lib/staff-session";

export default async function ItemLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!itemIdPattern.test(id)) notFound();
  if (!await getStaff()) redirect(`/login?item=${id}`);
  redirect(`/items?item=${id}`);
}
