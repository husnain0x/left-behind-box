import { MockAgent, setGlobalDispatcher } from "undici";

const agent = new MockAgent();
agent.disableNetConnect();
agent.enableNetConnect(/^127\.0\.0\.1:\d+$/);
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL/8AAAAASUVORK5CYII=", "base64");
agent.get("https://readinessqa.private.blob.vercel-storage.com").intercept({
  method: "GET",
  path: /^\/found-items\/[a-f0-9]{64}\?cache=0$/,
  headers: { authorization: "Bearer vercel_blob_rw_readinessqa_mock" },
}).reply(200, png, { headers: { "Content-Type": "image/png" } }).persist();
setGlobalDispatcher(agent);

const fetchWithoutRedirect = globalThis.fetch;
globalThis.fetch = (resource, options) => {
  if (String(resource) !== "https://api.resend.com/emails") return fetchWithoutRedirect(resource, options);
  if (!/^\d+$/.test(process.env.READINESS_EMAIL_PORT ?? "")) throw new Error("Mock email port required");
  return fetchWithoutRedirect("http://127.0.0.1:" + process.env.READINESS_EMAIL_PORT, options);
};
