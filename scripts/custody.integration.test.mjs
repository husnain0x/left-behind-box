import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import env from "@next/env";
import { database } from "../lib/database.ts";
import { listClaimContacts, linkClaimStay } from "../lib/claim-contacts.ts";
import { lockReviewCandidate } from "../lib/claim-decision.ts";
import { requiresManagerApproval } from "../lib/item-safety.ts";
import { reserveAiRequest } from "../lib/rate-limit.ts";

env.loadEnvConfig(process.cwd());
const target = new URL(process.env.DATABASE_URL);
if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) || target.searchParams.has("host")) {
  throw new Error("Run custody tests only against a disposable local PostgreSQL database.");
}
const pool = database();
after(() => pool.end());
const workspace = "audit-" + randomUUID();
const other = "audit-" + randomUUID();

test("same-room stays and report contacts stay inside the signed-in workspace", async () => {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const {rows: [room]} = await db.query("SELECT id FROM rooms LIMIT 1");
    const stays = [];
    for (const ws of [workspace, other]) {
      const {rows: [stay]} = await db.query(
        `INSERT INTO guest_stays (workspace_id, room_id, guest_name, guest_email, check_in, checkout)
         VALUES ($1,$2,'Sample','fiction@example.invalid','2026-09-11','2026-09-13') RETURNING id`, [ws,room.id]);
      stays.push(stay.id);
    }
    const {rows: [item]} = await db.query(
      `INSERT INTO found_items (workspace_id,room_id,category,description,found_at,shelf)
       VALUES ($1,$2,'Phone','Test handset',now(),'LOCKER-A') RETURNING id`, [workspace, room.id]);
    const { rows: [report] } = await db.query(
      `INSERT INTO lost_reports (workspace_id,guest_name,guest_email,category,lost_on,location,description,matched_item_id,matched_at)
       VALUES ($1,'Demo','report@example.invalid','Phone',current_date,'Lobby','Black phone',$2,now())
       RETURNING id`, [workspace,item.id]);
    const contacts = await listClaimContacts(db,item.id,workspace);
    assert.deepEqual(contacts.rows.map(c => c.id), [stays[0], "report:" + report.id]);
    await db.query("UPDATE lost_reports SET workspace_id=$1 WHERE id=$2", [other,report.id]);
    assert.equal((await listClaimContacts(db,item.id,workspace)).rowCount,1);
    assert.equal((await listClaimContacts(db,item.id,other)).rowCount,0);
    assert.equal((await linkClaimStay(db,item.id,stays[1],workspace)).rowCount,0);
    assert.equal((await linkClaimStay(db,item.id,stays[0],other)).rowCount,0);
    await db.query("SAVEPOINT boundary");
    await assert.rejects(
      db.query("UPDATE found_items SET stay_id=$2 WHERE id=$1", [item.id,stays[1]]),
      { code:"23503", constraint:"item_stay_matches_workspace_room" },
    );
    await db.query("ROLLBACK TO boundary");
    assert.equal((await linkClaimStay(db,item.id,stays[0],workspace)).rowCount,1);
    assert.equal((await listClaimContacts(db,item.id,workspace)).rows[0].primaryStay,true);
    for (const [category, sensitive, high, approval] of [
      ["Phone",false,false,true],["Laptop",false,false,true],["Watch",false,true,true],
      ["Passport",false,false,true],["Bank card",false,false,true],["Watch",true,false,true],
      ["Accessories",false,false,false],
    ]) {
      await db.query("UPDATE found_items SET category=$2,sensitive=$3,high_value=$4 WHERE id=$1",
        [item.id,category,sensitive,high]);
      const {rows: [state]} = await db.query("SELECT manager_required FROM item_release_state WHERE id=$1", [item.id]);
      assert.equal(state.manager_required,approval,category);
      assert.equal(requiresManagerApproval(category,sensitive,high),approval,category);
    }
  } finally {
    await db.query("ROLLBACK");
    db.release();
  }
});

test("review binds current, unambiguous evidence to the report, workspace and item", async () => {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const {rows:[item]}=await db.query(
      `INSERT INTO found_items (workspace_id,category,description,found_at,shelf)
       VALUES ($1,'Electronics','Test headset',now(),'A') RETURNING id`,[workspace]);
    const {rows:[report]}=await db.query(
      `INSERT INTO lost_reports (workspace_id,guest_name,guest_email,category,lost_on,location,description)
       VALUES ($1,'Demo','person@example.invalid','Electronics',current_date,'Lobby','Headphones') RETURNING id`,[workspace]);
    const {rows:[run]}=await db.query(
      `INSERT INTO ai_match_runs (workspace_id,report_id,trigger_type,mode,analysis_status,provider,model_name,
       prompt_version,input_hash,recommended_overall_action)
       VALUES ($1,$2,'manual','ai','match_suggested','fixture','fixture','test','fixture','Compare') RETURNING id`,
      [workspace,report.id]);
    const {rows:[candidate]}=await db.query(
      `INSERT INTO ai_match_candidates (run_id,workspace_id,item_id,rank,similarity_score,confidence_level,reason,recommended_next_action)
       VALUES ($1,$2,$3,1,70,'medium','Similar','manual_review') RETURNING id`, [run.id,workspace,item.id]);
    const check=(ws=workspace,r=report.id,i=item.id) => lockReviewCandidate(db,ws,r,i,candidate.id);
    assert.ok(await check());
    assert.equal(await check(other),false);
    assert.equal(await check(workspace,randomUUID()),false);
    assert.equal(await check(workspace,report.id,"LF-9999999"),false);
    await db.query("UPDATE ai_match_candidates SET similarity_score=49 WHERE id=$1", [candidate.id]);
    assert.equal(await check(),false);
    await db.query("UPDATE ai_match_candidates SET similarity_score=50 WHERE id=$1", [candidate.id]);
    assert.equal(await check(),true);
    await db.query("UPDATE ai_match_runs SET is_ambiguous=true WHERE id=$1",[run.id]);
    assert.equal(await check(),false);
    await db.query("UPDATE ai_match_runs SET is_ambiguous=false,mode='manual_fallback',analysis_status='fallback_only' WHERE id=$1",[run.id]);
    assert.equal(await check(),false);
  } finally {
    await db.query("ROLLBACK");
    db.release();
  }
});

test("one remaining AI request cannot be booked twice, including guest re-evaluations", async () => {
  try {
    for (const actor of [workspace, null]) {
      const requests = await Promise.all([1,2,3].map(() => reserveAiRequest(actor,workspace,1)));
      assert.equal(requests.filter(r => r.reservationId !== null).length,1);
    }
  } finally {
    await pool.query("DELETE FROM rate_limit_events WHERE bucket_key IN ($1,$2)",[`guest-reeval:${workspace}`,`match-inflight:${workspace}`]);
  }
});
