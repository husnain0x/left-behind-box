import type { MetadataRoute } from "next";
import { listRoomTypesWithGallery } from "@/lib/reservations/engine";
import { siteOrigin } from "@/lib/site-origin";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let base = "https://left-behind-box.vercel.app";
  try {
    base = siteOrigin("BETTER_AUTH_URL");
  } catch {
    // Fallback to production origin
  }

  const staticPaths = [
    "",
    "/rooms",
    "/offers",
    "/facilities",
    "/reserve",
    "/about",
    "/contact",
    "/lost-and-found",
    "/privacy",
    "/terms",
  ];

  const entries: MetadataRoute.Sitemap = staticPaths.map((path) => ({
    url: `${base}${path}`,
    lastModified: new Date(),
    changeFrequency: path === "" || path === "/rooms" ? "weekly" : "monthly",
    priority: path === "" ? 1 : path === "/rooms" || path === "/reserve" ? 0.9 : 0.7,
  }));

  try {
    const roomTypes = await listRoomTypesWithGallery();
    for (const rt of roomTypes) {
      entries.push({
        url: `${base}/rooms/${rt.slug}`,
        lastModified: new Date(),
        changeFrequency: "weekly",
        priority: 0.85,
      });
    }
  } catch {
    // Static sitemap still succeeds if DB unavailable at build time
  }

  return entries;
}
