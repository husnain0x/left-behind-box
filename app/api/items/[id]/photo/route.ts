import { findItemPhoto } from "@/lib/database";
import { readItemPhoto } from "@/lib/photo-storage";
import { getStaff } from "@/lib/staff-session";

export const dynamic = "force-dynamic";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  "Vary": "Cookie",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) {
    return new Response("Sign in to view this photo.", { status: 401, headers: privateHeaders });
  }

  const { id } = await params;
  try {
    const pathname = /^LF-\d{4,19}$/.test(id) ? await findItemPhoto(id, staff.workspaceId) : null;
    const photo = pathname ? await readItemPhoto(pathname) : null;
    if (!photo) return new Response("Photo not found.", { status: 404, headers: privateHeaders });

    return new Response(photo.stream, {
      headers: { ...privateHeaders, "Content-Type": photo.contentType },
    });
  } catch {
    return new Response("The photo is temporarily unavailable.", { status: 503, headers: privateHeaders });
  }
}
