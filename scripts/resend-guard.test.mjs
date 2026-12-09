import assert from "node:assert/strict";
import { test } from "node:test";
import { sendResendEmail } from "../lib/resend.ts";

test("claim email fails closed and normalizes the one approved inbox", async (t) => {
  const previousRecipient = process.env.CLAIM_TEST_RECIPIENT;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    calls.push(JSON.parse(options.body));
    return new Response(null, { status: 200 });
  });
  const send = (...to) => sendResendEmail("mock-key", "fixture-key", {
    from: "fixture@example.com", to, subject: "Fictional invite", text: "Fictional message",
  });
  try {
    const blocked = [
      ["unset", undefined, "guest@example.com"],
      ["blank", "   ", "guest@example.com"],
      ["malformed", "guest@@example.com", "guest@example.com"],
      ["address list", "guest@example.com, second@example.com", "guest@example.com"],
      ["mismatch", "approved@example.com", "guest@example.com"],
      ["multiple recipients", "approved@example.com", "approved@example.com", "guest@example.com"],
    ];
    for (const [label, setting, ...recipients] of blocked) {
      await t.test(label, async () => {
        if (setting === undefined) delete process.env.CLAIM_TEST_RECIPIENT;
        else process.env.CLAIM_TEST_RECIPIENT = setting;
        await assert.rejects(send(...recipients), /CLAIM_TEST_RECIPIENT/);
        assert.equal(calls.length, 0);
      });
    }
    process.env.CLAIM_TEST_RECIPIENT = "  APPROVED@example.com ";
    assert.equal((await send(" Approved@EXAMPLE.COM ")).status, 200);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].to, ["approved@example.com"]);
  } finally {
    if (previousRecipient === undefined) delete process.env.CLAIM_TEST_RECIPIENT;
    else process.env.CLAIM_TEST_RECIPIENT = previousRecipient;
  }
});
