import QRCode from "qrcode";
import { itemIdPattern } from "@/lib/claims";
import { database } from "@/lib/database";
import { getStaff } from "@/lib/staff-session";
import { siteOrigin } from "@/lib/site-origin";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return new Response(null, { status: 401, headers: privateHeaders });
  const { id } = await params;
  if (!itemIdPattern.test(id) ||
      !(await database().query("SELECT 1 FROM found_items WHERE id=$1 AND workspace_id=$2", [id, staff.workspaceId])).rowCount) {
    return new Response(null, { status: 404, headers: privateHeaders });
  }
  const destination = new URL(`/items/${id}`, siteOrigin("BETTER_AUTH_URL"));
  const image = await QRCode.toString(destination.href, { type: "svg", width: 256, errorCorrectionLevel: "M" });
  return new Response(image, { headers: { ...privateHeaders, "Content-Type": "image/svg+xml" } });
}
