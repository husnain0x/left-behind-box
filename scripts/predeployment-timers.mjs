import assert from "node:assert/strict";
import { connect, guestAddress, origin } from "./predeployment-db.mjs";

async function checkBoundaries() {
  const client = await connect();
  try {
    await client.query("BEGIN");
    for (const offset of [-10, 10]) {
      const { rows: [item] } = await client.query(
        "INSERT INTO found_items(category,description,found_at,shelf) " +
        "VALUES('Keys','Fictional hold boundary',(clock_timestamp() AT TIME ZONE hotel_time_zone()) - interval '30 days' + $1*interval '1 second','Fixture shelf') " +
        "RETURNING id, extract(epoch from ((hold_until AT TIME ZONE hotel_time_zone()) - found_at))::int AS duration",
        [offset],
      );
      assert.equal(item.duration, 30 * 86400);
      const { rows: [unclaimed] } = await client.query("SELECT bucket FROM item_custody WHERE id=$1", [item.id]);
      assert.equal(unclaimed.bucket, offset < 0 ? "donation" : "expiring");

      const { rows: [claim] } = await client.query(
        "INSERT INTO guest_claims(item_id,claimant_key,description) VALUES($1,$2,'Fictional deadline boundary') RETURNING id",
        [item.id, guestAddress("deadline")],
      );
      await client.query(
        "INSERT INTO claim_reviews(item_id,claim_id,decision,reviewer_name,decided_at,pickup_location,pickup_instructions,pickup_deadline) " +
        "SELECT $1,$2,'approved','Fixture staff',stamp - interval '14 days','Desk','Ask staff',stamp " +
        "FROM (SELECT clock_timestamp() + $3*interval '1 second' AS stamp) clock",
        [item.id, claim.id, offset],
      );
      const { rows: [approved] } = await client.query(
        "SELECT c.bucket, c.next_transition IS NULL AS no_future_transition, " +
        "extract(epoch from (c.pickup_deadline - r.decided_at))::int AS duration, " +
        "c.pickup_deadline <= statement_timestamp() AS overdue " +
        "FROM item_custody c JOIN claim_reviews r ON r.item_id=c.id WHERE c.id=$1",
        [item.id],
      );
      assert.deepEqual(approved, { bucket: "pickup", no_future_transition: offset < 0, duration: 14 * 86400, overdue: offset < 0 });

      const { rows: [invitation] } = await client.query(
        "INSERT INTO claim_invitations(item_id,token_hash,recipient,sender,origin) VALUES($1,$2,$3,$4,$5) " +
        "RETURNING extract(epoch from expires_at - statement_timestamp())::int AS duration",
        [item.id, (offset < 0 ? "a" : "b").repeat(64), guestAddress("deadline"), guestAddress("sender"), origin],
      );
      assert.equal(invitation.duration, 24 * 3600);
      await client.query("UPDATE claim_invitations SET expires_at=clock_timestamp()+$2*interval '1 second' WHERE item_id=$1", [item.id, offset]);
      const { rows: [link] } = await client.query("SELECT expires_at <= clock_timestamp() AS expired FROM claim_invitations WHERE item_id=$1", [item.id]);
      assert.equal(link.expired, offset < 0);
    }
    await client.query("ROLLBACK");
    console.log("PASS controlled ±10-second boundaries: 24-hour link, 14-day pickup, 30-day hold, overdue approved pickup stays in pickup queue");
  } finally {
    await client.end();
  }
}

checkBoundaries().catch(error => {
  console.error("Timer boundary check failed (" + error.name + ").");
  process.exitCode = 1;
});
