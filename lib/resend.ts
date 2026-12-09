import "server-only";

export function sendResendEmail(key: string, idempotencyKey: string, message: {
  from: string; to: string[]; subject: string; text: string;
}) {
  const testInbox = process.env.CLAIM_TEST_RECIPIENT?.trim().toLowerCase();
  if (testInbox && (message.to.length !== 1 || message.to[0].trim().toLowerCase() !== testInbox)) {
    return Promise.resolve(new Response(null, { status: 403 }));
  }
  return fetch("https://api.resend.com/emails", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(message),
  });
}
