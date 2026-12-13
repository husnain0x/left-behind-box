import "server-only";

export function siteOrigin(setting: "BETTER_AUTH_URL" | "CLAIM_BASE_URL") {
  const hosted = process.env.VERCEL === "1";
  const previewOrigin =
    process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : undefined;
  const configured = process.env[setting] || previewOrigin || (!hosted ? "http://127.0.0.1:3000" : undefined);
  if (!configured) throw new Error(`Set ${setting} to the final HTTPS origin.`);
  const url = new URL(configured);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      (hosted ? url.protocol !== "https:" || local : url.protocol !== "https:" && !(url.protocol === "http:" && local))) {
    throw new Error(`Set ${setting} to a single valid origin.`);
  }
  return url.origin;
}
