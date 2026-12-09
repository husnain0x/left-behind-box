import "server-only";

const singleAddress = /^(?=.{3,254}$)[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const normalized = (address: string) => address.trim().toLowerCase();

export function testRecipientError(addresses: string[]) {
  const approved = normalized(process.env.CLAIM_TEST_RECIPIENT ?? "");
  if (!singleAddress.test(approved) || approved.indexOf("@") > 64) {
    return "Set CLAIM_TEST_RECIPIENT to one valid test email address before sending.";
  }
  if (addresses.length !== 1 || normalized(addresses[0]) !== approved) {
    return "Email is restricted to the approved CLAIM_TEST_RECIPIENT. Check the guest email and test settings.";
  }
}

export function sendResendEmail(key: string, idempotencyKey: string, message: {
  from: string; to: string[]; subject: string; text: string;
}) {
  const error = testRecipientError(message.to);
  if (error) return Promise.reject(new Error(error));
  return fetch("https://api.resend.com/emails", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({
      from: message.from, to: message.to.map(normalized), subject: message.subject, text: message.text,
    }),
  });
}
