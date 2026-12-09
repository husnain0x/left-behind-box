import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { connect, databaseUrl, getToken, guestAddress, origin as base } from "./predeployment-db.mjs";

const { chromium } = await import(pathToFileURL(join(process.env.READINESS_PLAYWRIGHT, "playwright-core", "index.mjs")).href);
const { default: decodeQr } = await import(pathToFileURL(join(process.env.READINESS_DECODER, "jsqr", "dist", "jsQR.js")).href);
let db;
const secret = randomBytes(40).toString('base64url');
const passwords = ['front','manager','house'].map(() => randomBytes(20).toString('base64url'));
const suffix = randomUUID().slice(0,8);
const ada = guestAddress('ada-' + suffix);
const ben = guestAddress('ben-' + suffix);
const subject = 'QA charger ' + suffix;
const captured = [];
let browser, child, mock, stage='test setup';
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
const ok = name => console.log('PASS ' + name);
const width = async p => assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
async function login(index,mobile=false,url='/') {
 const context = await browser.newContext(mobile ? {viewport:{width:320,height:780},isMobile:true,hasTouch:true} : {});
 const page = await context.newPage();
 await page.goto(base + url);
 await page.waitForLoadState('networkidle');
 async function tryLogin() {
  await page.getByLabel('Staff email').fill(['frontdesk@example.com','manager@example.com','housekeeping@example.com'][index]);
  await page.getByLabel('Password').fill(passwords[index]);
  const [response] = await Promise.all([page.waitForResponse(r=>r.url()===base+'/api/auth/sign-in/email'),page.getByRole('button',{name:'Sign in'}).click()]);
  return response.status();
 }
 let status = await tryLogin();
 if(status===429) {
  await wait(12000);
  status=await tryLogin();
 }
 assert.equal(status,204);
 await page.waitForURL(u=>u.pathname==='/');
 return {page,context};
}
async function open(page,item) {
 await page.goto(base+'/?item='+item);
 const dialog=page.getByRole('dialog');
 await dialog.getByRole('heading',{name:item,exact:true}).waitFor();
 await dialog.getByText('Loading claim details…',{exact:true}).waitFor({state:'hidden'});
 return dialog;
}
async function report(guest,name,email,category='Electronics') {
 const page=await guest.newPage();
 await page.goto(base+'/report');
 await page.waitForLoadState('networkidle');
 await page.getByLabel('Your name').fill(name);
 await page.getByLabel('Email address').fill(email);
 await page.getByLabel('Category').selectOption(category);
 await page.getByLabel('Date lost').fill('2026-12-09');
 await page.getByLabel('Where you last saw it').fill('Fictional hotel lobby');
 await page.getByLabel('Brief description').fill('A found item in a blue case.');
 await page.getByRole('button',{name:'Submit report'}).click();
 await page.getByText(/Report received/).waitFor();
 assert.ok(!(await page.locator('main').innerText()).includes(subject));
 await width(page);
 return page;
}
async function selectContact(dialog,email) {
 const picker=dialog.getByLabel('Invitation contact');
 if(await picker.count()){
  const option=picker.locator('option').filter({hasText:email});
  await picker.selectOption(await option.getAttribute('value'));
 }
}
async function invite(dialog,email,button='Send claim invitation') {
 await selectContact(dialog,email);
 const old=captured.length;
 await dialog.getByRole('button',{name:button,exact:true}).click();
 await dialog.getByText('Invitation accepted by email provider',{exact:true}).waitFor();
 assert.equal(captured.length,old+1);
 const msg=captured.at(-1);
 assert.deepEqual(msg.to,[email]);
 const link=msg.text.match(/http:\/\/127\.0\.0\.1:3243\/claim#[A-Za-z0-9_-]{43}/)?.[0];
 assert.ok(link && !msg.text.includes(subject));
 return link;
}
const submitClaim = async (p,link,answer) => {
 await p.goto(link);
 const description=p.locator('#claim-description');
 await description.fill(answer);
 await p.getByRole('button',{name:'Submit claim'}).click();
 await p.getByText('Claim received',{exact:true}).waitFor();
};
const getClaim = (dialog,email) => dialog.locator('.claim-review').filter({hasText:email});
async function approve(card) {
 await card.getByRole('button',{name:'Approve claim',exact:true}).click();
 await card.getByLabel('Pickup location').fill('Front desk');
 await card.getByLabel('Pickup instructions').fill('Ask the fictional front desk team.');
 await card.getByRole('button',{name:'Confirm approval'}).click();
 await card.getByText('Approved',{exact:true}).waitFor();
}
async function pickup(card,name) {
 await card.getByRole('button',{name:'Record pickup',exact:true}).click();
 await card.getByLabel('Recipient name').fill(name);
 const unlock=card.getByLabel('Guest demonstrated unlock at pickup');
 if(await unlock.count()) await unlock.check();
}
async function fixtureLink(item,email) {
 const token=randomBytes(32).toString('base64url');
 await db.query("INSERT INTO claim_invitations(item_id,token_hash,recipient,sender,origin,delivery) VALUES($1,$2,$3,'qa-sender@example.com',$4,'sent')",[item,createHash('sha256').update(token).digest('hex'),email,base]);
 return base+'/claim#'+token;
}
async function logItem(page,category,description,highValue=false,sensitive=false) {
 await page.goto(base+'/log');
 await page.waitForLoadState('networkidle');
 await page.getByLabel('Category').selectOption(category);
 await page.getByLabel('Description',{exact:true}).fill(description);
 if(highValue)await page.getByLabel('High-value',{exact:true}).check();
 if(sensitive)await page.getByLabel('Sensitive',{exact:true}).check();
 await page.getByLabel('Date found').fill('2026-12-10');
 await page.getByLabel('Time found').fill('01:00');
 await page.getByLabel('Found at').selectOption('lobby');
 await page.getByLabel('Storage shelf').fill('QA A2');
 await page.getByRole('button',{name:'Save item'}).click();
 await page.waitForURL(u=>u.searchParams.has('saved'));
 return new URL(page.url()).searchParams.get('saved');
}
async function match(page,email,item) {
 await page.goto(base+'/reports');
 const report=page.locator('article').filter({hasText:email}).first();
 await report.getByLabel('Found item').selectOption(item);
 await report.getByRole('button',{name:'Match report'}).click();
 await report.getByRole('link',{name:'Open matched item '+item}).waitFor();
}
async function run() {
 stage='verified database connection';
 db = await connect();
 await new Promise(resolve=>{
  mock=createServer(async(req,res)=>{
   let body=''; for await(const chunk of req) body+=chunk;
   const email=JSON.parse(body);
   if(email.to.length !== 1 || email.to[0] !== ada){res.writeHead(422).end();return;}
   captured.push(email);
   if (process.env.READINESS_SUITE === 'focused' && email.subject === 'Your lost property claim was approved' && captured.filter(value => value.subject === email.subject).length === 1) {
     res.writeHead(422, {'Content-Type':'application/json'}).end('{}'); return;
   }
   res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({id:'test-'+captured.length}));
  }).listen(0,'127.0.0.1',resolve);
 });
 const env={...process.env,DATABASE_URL:databaseUrl(),BETTER_AUTH_URL:base,CLAIM_BASE_URL:base,BETTER_AUTH_SECRET:secret,
  DEMO_FRONT_DESK_PASSWORD:passwords[0],DEMO_MANAGER_PASSWORD:passwords[1],DEMO_HOUSEKEEPING_PASSWORD:passwords[2],
  RESEND_API_KEY:'mock-key-no-provider-access',CLAIM_FROM_EMAIL:'qa-sender@example.com',CLAIM_TEST_RECIPIENT:ada,
  BLOB_READ_WRITE_TOKEN:'vercel_blob_rw_readinessqa_mock', READINESS_EMAIL_PORT:String(mock.address().port),
  NODE_OPTIONS:'--import '+new URL("./predeployment-provider-mock.mjs", import.meta.url).href};
 stage='fictional staff setup';
 const setup=spawnSync(process.execPath,['scripts/setup-staff.mjs'],{env,stdio:'pipe',windowsHide:true});
 assert.equal(setup.status,0);
 stage='isolated preview launch';
 const occupied = await fetch(base+'/report', { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);
 assert.equal(occupied,false);
 child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3243'],{env,stdio:'ignore',windowsHide:true});
 let ready = false;
 for(let attempt=0;attempt<100&&!ready;attempt++){
  ready = await fetch(base+'/report').then(response=>response.ok,()=>false);
  if(!ready) await wait(200);
 }
 assert.ok(ready);
 browser=await chromium.launch({channel:'chrome',headless:true});


 if(process.env.READINESS_SUITE === 'focused') {
  const front=await login(0), manager=await login(1,true);
  const guest=await browser.newContext({viewport:{width:320,height:800},isMobile:true,hasTouch:true});
  stage='public report, private photo mock, and email retry';
  const item=await logItem(front.page,'Keys','Fictional lobby keys '+suffix);
  const photoPath='found-items/'+createHash('sha256').update(suffix).digest('hex');
  await db.query('UPDATE found_items SET photo_pathname=$2 WHERE id=$1',[item,photoPath]);
  const guestPage=await report(guest,'Ada Fictional',ada,'Keys');
  await match(front.page,ada,item);
  const first=await open(front.page,item);
  assert.equal(await first.getByRole('button',{name:'Record pickup',exact:true}).count(),0);
  assert.equal((await guest.request.get(base+'/api/items/'+item+'/photo')).status(),401);
  const photo=await front.context.request.get(base+'/api/items/'+item+'/photo');
  assert.equal(photo.status(),200);
  assert.equal(photo.headers()['content-type'],'image/png');
  assert.ok(photo.headers()['cache-control'].includes('no-store'));
  assert.ok((await photo.body()).subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
  const link=await invite(first,ada);
  const expires=(await db.query('SELECT extract(epoch from expires_at-clock_timestamp())::int AS ttl FROM claim_invitations WHERE item_id=$1',[item])).rows[0].ttl;
  assert.ok(expires>86340 && expires<=86400);
  await submitClaim(guestPage,link,'A small ring with two keys.');
  const card=getClaim(await open(front.page,item),ada);
  await approve(card);
  const before=(await db.query('SELECT pickup_deadline FROM claim_reviews WHERE item_id=$1',[item])).rows[0].pickup_deadline;
  await card.getByRole('button',{name:'Send approval email',exact:true}).click();
  await card.getByRole('button',{name:'Retry approval email',exact:true}).waitFor();
  await card.getByRole('button',{name:'Retry approval email',exact:true}).click();
  await card.getByText(/Accepted by Resend/).waitFor();
  const after=(await db.query('SELECT pickup_deadline FROM claim_reviews WHERE item_id=$1',[item])).rows[0].pickup_deadline;
  assert.deepEqual(before,after);
  await pickup(card,'Ada Fictional');
  await card.getByRole('button',{name:'Confirm collection'}).click();
  await card.getByText('Picked up',{exact:true}).waitFor();
  assert.equal((await db.query('SELECT method FROM claim_handovers WHERE item_id=$1',[item])).rows[0].method,'pickup');
  ok('standalone lobby report, private photo mock, 24-hour link, approval retry, and pickup');
  stage='blocked approval with unchanged claim state';
  const blocked=await logItem(front.page,'Keys','Fictional blocked test '+suffix);
  const blockedPage=await guest.newPage();
  await submitClaim(blockedPage,await fixtureLink(blocked,ben),'Two keys on a red ring.');
  const blockedCard=getClaim(await open(front.page,blocked),ben);
  await approve(blockedCard);
  const attempts=captured.length;
  await blockedCard.getByRole('button',{name:'Send approval email',exact:true}).click();
  await blockedCard.getByText(/Email is restricted to the approved/).waitFor();
  assert.equal(captured.length,attempts);
  assert.deepEqual((await db.query('SELECT decision,email_status,email_first_attempt FROM claim_reviews WHERE item_id=$1',[blocked])).rows[0],{decision:'approved',email_status:'unsent',email_first_attempt:null});
  ok('mismatched approval made zero transport calls, kept approval, and did not start retry window');
  stage='standalone sensitive upgrade, both flags / both release actions';
  const flagged = await logItem(front.page,'Accessories','Fictional high-value watch '+suffix,true);
  const claimant=await guest.newPage();
  await submitClaim(claimant,await fixtureLink(flagged,ada),'Watch with a red strap.');
  const staleA=getClaim(await open(front.page,flagged),ada);
  await approve(staleA);
  await pickup(staleA,'Ada Fictional');
  const staleB=getClaim(await open(await front.context.newPage(),flagged),ada);
  await staleB.getByRole('button',{name:'Record shipment'}).click();
  await staleB.getByLabel('Carrier').fill('Fictional courier');
  await staleB.getByLabel('Tracking number').fill('QA-TRACK-66');
  const flags=await open(manager.page,flagged);
  await flags.getByText('Edit release flags',{exact:true}).click();
  assert.equal(await flags.getByLabel('High-value',{exact:true}).isChecked(),true);
  await flags.getByLabel('Sensitive',{exact:true}).check();
  await flags.getByRole('button',{name:'Save release flags'}).click();
  await flags.getByText(/Release flags.*High-value on.*Sensitive on/).waitFor();
  await Promise.all([staleA.getByRole('button',{name:'Confirm collection'}).click(),staleB.getByRole('button',{name:'Confirm dispatch'}).click()]);
  await Promise.all([staleA.getByText('A manager must approve this sensitive claim before release.',{exact:true}).waitFor(),
  staleB.getByText('A manager must approve this sensitive claim before release.',{exact:true}).waitFor()]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM claim_handovers WHERE item_id=$1',[flagged])).rows[0].n,0);
  const waiting=getClaim(await open(manager.page,flagged),ada);
  await waiting.getByRole('button',{name:'Approve sensitive release'}).click();
  await waiting.getByRole('button',{name:'Record shipment'}).waitFor();
  assert.equal((await db.query('SELECT count(*)::int AS n FROM sensitive_claim_approvals a JOIN guest_claims c ON c.id=a.claim_id WHERE c.item_id=$1',[flagged])).rows[0].n,1);
  ok('both flags active, stale pickup and shipment blocked, manager decision recorded');
  stage='320 px and desktop layouts';
  const layoutGuest=await guest.newPage();
  const replyItem=await logItem(front.page,'Keys','Fictional follow-up item '+suffix);
  const replyLink=await fixtureLink(replyItem,ada);
  await submitClaim(layoutGuest,replyLink,'A brass key with a wide head.');
  const replyCard=getClaim(await open(front.page,replyItem),ada);
  await replyCard.getByRole('button',{name:'Needs more detail',exact:true}).click();
  await replyCard.getByLabel('Question for the guest').fill('What shape was the key head?');
  await replyCard.getByRole('button',{name:'Save question'}).click();
  await replyCard.getByText('Awaiting reply',{exact:true}).waitFor();
  for(const viewport of [320,1280]){
   for(const page of [front.page,manager.page,layoutGuest])await page.setViewportSize({width:viewport,height:800});
   await layoutGuest.goto(base+'/report');
   await layoutGuest.getByRole('button',{name:'Submit report'}).waitFor();
   await width(layoutGuest);
   await layoutGuest.goto(replyLink);
   await layoutGuest.getByRole('button',{name:'Send reply'}).waitFor();
   await width(layoutGuest);
   const at=getClaim(await open(front.page,replyItem),ada);
   await at.getByRole('button',{name:'Decline claim',exact:true}).waitFor();
   assert.ok(await front.page.getByRole('dialog').evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
   await manager.page.goto(base+'/manager?list=sensitive');
   await manager.page.getByRole('link',{name:/Sensitive/}).waitFor();
   await width(manager.page);
   await front.page.goto(base+'/items/'+item+'/label');
   await front.page.getByRole('button',{name:'Print label'}).waitFor();
   await width(front.page);
  }
  ok('report, guest reply, staff review, manager queue, and print label usable at 320 and 1280 px');
  assert.equal(captured.length,3);
 return;
 }
 const guestA=await browser.newContext({viewport:{width:320,height:800},isMobile:true,hasTouch:true});
 const guestB=await browser.newContext();
 const front=await login(0), manager=await login(1,true), house=await login(2);
 const phone=await logItem(house.page,'Electronics',subject);
 const similar=await logItem(house.page,'Electronics',subject+' similar');
 const timer=spawnSync(process.execPath,['scripts/demo-holds.mjs'],{env,stdio:'pipe',windowsHide:true});
 assert.equal(timer.status,0);
 const minute=(await db.query("SELECT id FROM found_items WHERE description='DEMO — one-minute hold' ORDER BY item_number DESC LIMIT 1")).rows[0].id;
 const timerPage=await manager.context.newPage();
 await timerPage.goto(base+'/manager?list=donation');
 assert.equal(await timerPage.getByRole('link',{name:'Open details for '+minute}).count(),0);
 assert.equal((await db.query("SELECT room_id,stay_id,extract(epoch from ((hold_until AT TIME ZONE hotel_time_zone())-found_at))::int AS hold FROM found_items WHERE id=$1",[phone])).rows[0].hold,2592000);
 assert.equal((await db.query("SELECT stay_id FROM found_items WHERE id=$1",[phone])).rows[0].stay_id,null);
 stage='1 public report and staff matching';
 console.log('1. PUBLIC REPORTS AND STAFF MATCHING');
 const [guestPageA,guestPageB]=await Promise.all([report(guestA,'Ada Fictional',ada),report(guestB,'Ben Fictional',ben)]);
 assert.equal((await guestA.request.get(base+'/reports',{maxRedirects:0})).status(),307);
 assert.equal((await house.context.request.get(base+'/reports')).status(),403);
 await front.page.goto(base+'/reports');
 for(const email of [ada,ben]){
  const report=front.page.locator('article').filter({hasText:email});
  await report.getByLabel('Found item').selectOption(phone);
  await report.getByRole('button',{name:'Match report'}).click();
  await report.getByRole('link',{name:'Open matched item '+phone}).waitFor();
 }
 assert.equal((await db.query('SELECT count(*)::int AS n FROM lost_reports WHERE matched_item_id=$1',[phone])).rows[0].n,2);
 assert.equal((await db.query("SELECT release_claim_id FROM item_release_state WHERE id=$1",[phone])).rows[0].release_claim_id,null);
 assert.equal((await guestA.request.get(base+'/stays',{maxRedirects:0})).status(),307);
 assert.equal((await guestA.request.get(base+'/?item='+phone,{maxRedirects:0})).status(),307);
 assert.equal((await guestA.request.get(base+'/api/items/'+phone+'/photo')).status(),401);
 assert.equal((await house.context.request.get(base+'/manager?list=sensitive')).status(),403);
 ok('two fictional reports submitted, matched, and access restricted');
 stage='2 QR authentication and 320 px layout';
 console.log('2. STAFF QR LABELS AND MOBILE LAYOUT');
 const qrPath='/api/items/'+phone+'/label';
 stage='QR anonymous image response';
 assert.equal((await guestA.request.get(base+qrPath)).status(),401);
 stage='QR anonymous page redirect';
 assert.equal((await guestA.request.get(base+'/items/'+phone+'/label',{maxRedirects:0})).status(),307);
 stage='QR staff image headers';
 const qr=await house.context.request.get(base+qrPath);
 assert.equal(qr.status(),200);
 assert.equal(qr.headers()['cache-control'],'private, no-store');
 stage='QR graphic encodes the protected route';
 const { data: pixels, info } = await sharp(await qr.body()).ensureAlpha().raw().toBuffer({ resolveWithObject:true });
 const decoded=decodeQr(new Uint8ClampedArray(pixels),info.width,info.height);
 assert.equal(decoded?.data,base+'/items/'+phone);
 stage='QR route returns to item after login';
 const scan=await login(2,true,new URL(decoded.data).pathname);
 await scan.page.getByRole('dialog').getByRole('heading',{name:phone,exact:true}).waitFor();
 await scan.page.getByRole('link',{name:'Print QR label'}).click();
 await scan.page.getByRole('button',{name:'Print label'}).waitFor();
 stage='QR print page fits mobile width';
 await width(scan.page);
 assert.equal((await scan.page.locator('.printed-label').innerText()).trim().replace(/\s+/g,' '),'Left-Behind Box '+phone+' Print label');
 await scan.page.emulateMedia({media:'print'});
 assert.equal((await scan.page.locator('.printed-label').innerText()).trim().replace(/\s+/g,' '),'Left-Behind Box '+phone);
 assert.equal((await scan.page.pdf()).subarray(0,4).toString(),'%PDF');
 assert.equal(await scan.page.getByRole('button',{name:'Print label'}).isVisible(),false);
 await scan.page.emulateMedia({media:'screen'});
 await manager.page.goto(base+'/reports');
 stage='staff reports page fits mobile width';
 await width(manager.page);
 ok('decoded QR is exactly the protected item URL; scan survives login; print media and in-memory PDF checked');
 stage='3 legacy and first claimant';
 console.log('3. CLAIM FOLLOW-UPS, DISPUTES AND SENSITIVE ITEMS');
 const legacy=await guestA.newPage();
 await legacy.goto(base+'/claim#'+getToken('pickup'));
 await legacy.getByText('Picked up',{exact:true}).waitFor();
 assert.equal((await db.query("SELECT staff_name FROM claim_handovers WHERE item_id='LF-0002'")).rows[0].staff_name,'Fixture handler');
 const legacyShipment=await guestA.newPage();
 await legacyShipment.goto(base+'/claim#'+getToken('shipment'));
 await legacyShipment.getByText('Shipped',{exact:true}).waitFor();
 await legacyShipment.getByText(/Fixture courier.*QA-TRACK-23/).waitFor();
 const active=await guestA.newPage();
 await active.goto(base+'/claim#'+getToken('active'));
 await active.getByRole('button',{name:'Submit claim'}).waitFor();
 ok('active pre-007 claim form and completed pickup and shipment work after both migrations');
 const first=await open(front.page,phone);
 stage='app email allowlist rejection';
 await selectContact(first,ben);
 const beforeBlocked=captured.length;
 await first.getByRole('button',{name:'Send claim invitation',exact:true}).click();
 await first.getByText(/Email is restricted to the approved/).waitFor();
 assert.equal(captured.length,beforeBlocked);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM claim_invitations WHERE item_id=$1',[phone])).rows[0].n,0);
 const another=await open(front.page,phone);
 const linkA=await invite(another,ada);
 const initial=(await db.query('SELECT expires_at FROM claim_invitations WHERE item_id=$1 AND recipient=$2',[phone,ada])).rows[0].expires_at;
 const second=await guestA.newPage();
 const duplicateTabs=[guestPageA,second];
 await Promise.all(duplicateTabs.map(async page=>{
  await page.goto(linkA);
  await page.locator('#claim-description').fill('Blue charger with a worn corner.');
 }));
 await Promise.all(duplicateTabs.map(async page=>{
  await page.getByRole('button',{name:'Submit claim'}).click();
  await page.getByText('Claim received',{exact:true}).waitFor();
 }));
 const retryPage=await guestA.newPage();
 await retryPage.goto(linkA);
 await retryPage.getByText('Claim received',{exact:true}).waitFor();
 assert.equal((await db.query('SELECT disputed FROM item_claim_state WHERE id=$1',[phone])).rows[0].disputed,false);
 await guestPageA.reload();
 await guestPageA.getByText('Claim received',{exact:true}).waitFor();
 assert.deepEqual((await db.query('SELECT expires_at FROM claim_invitations WHERE item_id=$1 AND recipient=$2',[phone,ada])).rows[0].expires_at,initial);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM guest_claims WHERE item_id=$1',[phone])).rows[0].n,1);
 ok('original legacy link and pickup, fixed expiry, and one claim after refresh');
 stage='follow-up and renewed link';
 let staffDialog=await open(front.page,phone);
 let adaCard=getClaim(staffDialog,ada);
 await adaCard.getByRole('button',{name:'Needs more detail',exact:true}).click();
 await adaCard.getByLabel('Question for the guest').fill('Which corner was worn?');
 await adaCard.getByRole('button',{name:'Save question',exact:true}).click();
 stage='staff question appears in claim history';
 await adaCard.getByText('Awaiting reply',{exact:true}).waitFor();
 await db.query("UPDATE claim_invitations SET expires_at=now()-interval '1 second' WHERE item_id=$1 AND recipient=$2",[phone,ada]);
 await guestPageA.reload();
 stage='guest sees original link expiry';
 await guestPageA.getByText(/This claim link has expired/).waitFor();
 staffDialog=await open(front.page,phone);
 stage='staff issues a fresh mock invitation';
 const freshA=await invite(staffDialog,ada,'Issue fresh claim link');
 assert.notEqual(freshA,linkA);
 await guestPageA.goto(freshA);
 stage='guest replies from the renewed link';
 await guestPageA.getByLabel('Which corner was worn?').fill('The lower left corner was rubbed smooth.');
 await guestPageA.getByRole('button',{name:'Send reply',exact:true}).click();
 await guestPageA.getByText('Your reply was sent to the hotel.',{exact:true}).waitFor();
 await guestPageA.reload();
 await guestPageA.getByText('Claim received',{exact:true}).waitFor();
 assert.equal((await db.query('SELECT count(*)::int AS n FROM guest_claims WHERE item_id=$1',[phone])).rows[0].n,1);
 staffDialog=await open(front.page,phone);
 adaCard=getClaim(staffDialog,ada);
 stage='staff can read reply and approve original claim';
 await adaCard.getByText('The lower left corner was rubbed smooth.',{exact:true}).waitFor();
 await approve(adaCard);
 assert.equal((await db.query('SELECT extract(epoch from (pickup_deadline-decided_at))::int AS seconds FROM claim_reviews WHERE item_id=$1',[phone])).rows[0].seconds,1209600);
 ok('staff question, expired link, fresh link, guest reply, and preserved claim identity');
 stage='late competing claimant and stale release controls';
 const stalePickup=getClaim(await open(front.page,phone),ada);
 await pickup(stalePickup,'Ada Fictional');
 const staleShipmentPage=await front.context.newPage();
 const staleShipment=getClaim(await open(staleShipmentPage,phone),ada);
 await staleShipment.getByRole('button',{name:'Record shipment',exact:true}).click();
 await staleShipment.getByLabel('Carrier').fill('Fictional carrier');
 await staleShipment.getByLabel('Tracking number').fill('QA-TRACK-42');
 const linkB=await fixtureLink(phone,ben);
 await submitClaim(guestPageB,linkB,'A phone with a matte case.');
 const bBody=await guestPageB.locator('body').innerText();
 assert.ok(!bBody.includes('lower left')&&!bBody.includes(ada)&&!bBody.includes('Front desk'));
 await guestPageA.reload();
 await guestPageA.getByText(/Wait for confirmation/).waitFor();
 await Promise.all([stalePickup.getByRole('button',{name:'Confirm collection'}).click(),staleShipment.getByRole('button',{name:'Confirm dispatch'}).click()]);
 await Promise.all([stalePickup.getByText(/This item is disputed/).waitFor(),staleShipment.getByText(/This item is disputed/).waitFor()]);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM claim_handovers WHERE item_id=$1',[phone])).rows[0].n,0);
 const frontDispute=await open(front.page,phone);
 assert.equal(await frontDispute.getByRole('button',{name:'Record verified claim'}).count(),0);
 await frontDispute.getByText(/A manager must select/).waitFor();
 await manager.page.goto(base+'/manager?list=disputed');
 await manager.page.getByRole('link',{name:'Open details for '+phone}).waitFor();
 await manager.page.getByText(/Competing claimants/).waitFor();
 await width(manager.page);
 const dq=manager.page.getByRole('link',{name:/Disputed/});
 assert.equal(Number(await dq.locator('strong').innerText()),await manager.page.locator('.dashboard-list > li').count());
 const flags=await open(manager.page,phone);
 await flags.getByText('Edit release flags',{exact:true}).click();
 await flags.getByLabel('Sensitive',{exact:true}).check();
 await flags.getByRole('button',{name:'Save release flags'}).click();
 await flags.getByText(/Release flags.*Sensitive on/).waitFor();
 await manager.page.goto(base+'/manager?list=sensitive');
 await manager.page.getByRole('link',{name:'Open details for '+phone}).waitFor();
 await manager.page.getByText(/Resolve the dispute and confirm/).waitFor();
 const sq=manager.page.getByRole('link',{name:/Sensitive/});
 assert.equal(Number(await sq.locator('strong').innerText()),await manager.page.locator('.dashboard-list > li').count());
 ok('distinct claimant dispute, separate guest views, and stale pickup and shipment both blocked');
 stage='manager decision and concurrent pickup versus shipment';
 const managerDialog=await open(manager.page,phone);
 const verified=managerDialog.getByLabel('Verified claim');
 const option=verified.locator('option').filter({hasText:ada});
 await verified.selectOption(await option.getAttribute('value'));
 await managerDialog.getByLabel('Verification reason').fill('Exterior wear and case matched the in-person inspection.');
 const [managerMutation]=await Promise.all([
  manager.page.waitForRequest(req=>req.method()==='POST'&&Boolean(req.headers()['next-action'])),
  managerDialog.getByRole('button',{name:'Record verified claim'}).click(),
 ]);
 const denial=await house.context.request.post(base+'/?item='+phone,{
  headers:{'next-action':managerMutation.headers()['next-action'],'content-type':managerMutation.headers()['content-type'],origin:base},
  data:managerMutation.postDataBuffer(),
 });
 assert.ok((await denial.text()).includes('Manager access is required'));
 await managerDialog.getByText('Manager selected a verified claim',{exact:true}).waitFor();
 assert.equal((await db.query("SELECT release_claim_id FROM item_release_state WHERE id=$1",[phone])).rows[0].release_claim_id,null);
 const [approvalMutation]=await Promise.all([
  manager.page.waitForRequest(req=>req.method()==='POST'&&Boolean(req.headers()['next-action'])),
  managerDialog.getByRole('button',{name:'Approve sensitive release'}).click(),
 ]);
 const approvalDenial=await house.context.request.post(base+'/?item='+phone,{
  headers:{'next-action':approvalMutation.headers()['next-action'],'content-type':approvalMutation.headers()['content-type'],origin:base},
  data:approvalMutation.postDataBuffer(),
 });
 assert.ok((await approvalDenial.text()).includes('Manager access is required'));
 await managerDialog.getByText(/Manager approved sensitive release/).waitFor();
 const secondFrontPage=await front.context.newPage();
 const [readyA,readyB]=await Promise.all([open(front.page,phone),open(secondFrontPage,phone)]);
 const [cardA,cardB]=[getClaim(readyA,ada),getClaim(readyB,ada)];
 const reason='Exterior wear and case matched the in-person inspection.';
 const chosen=(await db.query('SELECT d.reason,c.claimant_key FROM claim_dispute_resolutions d JOIN guest_claims c ON c.id=d.claim_id WHERE d.item_id=$1',[phone])).rows;
 assert.deepEqual(chosen,[{reason,claimant_key:ada}]);
 for(const queue of ['disputed','sensitive']){
  const queuePage=await manager.context.newPage();
  await queuePage.goto(base+'/manager?list='+queue);
  const current=queuePage.locator('nav[aria-label="Item queues"] a[aria-current="page"]');
  await current.waitFor();
  assert.equal(await queuePage.getByRole('link',{name:'Open details for '+phone}).count(),0);
  assert.equal(Number(await current.locator('strong').innerText()),await queuePage.locator('.dashboard-list > li').count());
  await queuePage.close();
 }
 await pickup(cardA,'Ada Fictional');
 await cardB.getByRole('button',{name:'Record shipment',exact:true}).click();
 await cardB.getByLabel('Carrier').fill('Race courier');
 await cardB.getByLabel('Tracking number').fill('QA-RACE-99');
 await Promise.all([cardA.getByRole('button',{name:'Confirm collection'}).click(),cardB.getByRole('button',{name:'Confirm dispatch'}).click()]);
 await Promise.all([cardA.getByText(/Picked up|Shipped/).first().waitFor(),cardB.getByText(/Picked up|Shipped/).first().waitFor()]);
 const rejections=(await cardA.getByRole('alert').count())+(await cardB.getByRole('alert').count());
 assert.equal(rejections,1);
 const saved=(await db.query('SELECT method, demonstrated_unlock FROM claim_handovers WHERE item_id=$1',[phone])).rows;
 assert.equal(saved.length,1);
 assert.ok(['pickup','shipment'].includes(saved[0].method));
 await guestPageA.reload();
 await guestPageA.getByText(saved[0].method==='pickup'?'Picked up':'Shipped',{exact:true}).waitFor();
 const [guestResponse]=await Promise.all([
  guestPageB.waitForResponse(response=>response.request().method()==='POST'&&response.url()===base+'/claim'),
  guestPageB.reload(),
 ]);
 await guestPageB.getByText('Claim received',{exact:true}).waitFor();
 const other=(await guestPageB.locator('main').innerText());
 assert.ok(!other.includes('Picked up')&&!other.includes('Shipped')&&!other.includes('QA-RACE-99')&&!other.includes(reason)&&!other.includes('rubbed smooth'));
 const serialized=await guestResponse.text();
 assert.ok(!serialized.includes('QA-RACE-99')&&!serialized.includes(reason)&&!serialized.includes('rubbed smooth'));
 assert.equal((await db.query('SELECT count(*)::int AS n FROM guest_claims WHERE item_id=$1',[similar])).rows[0].n,0);
 ok('overlapping queues, manager-only resolution, one concurrent pickup/shipment handover, private outcomes, and similar charger unaffected');
 stage='manual High-value watch and phone unlock';
 const watch=await logItem(house.page,'Accessories','Fictional watch '+suffix,true,false);
 const watchGuest=await guestA.newPage();
 await submitClaim(watchGuest,await fixtureLink(watch,ada),'Watch with a silver strap.');
 const watchCard=getClaim(await open(front.page,watch),ada);
 await approve(watchCard);
 await pickup(watchCard,'Ada Fictional');
 await watchCard.getByRole('button',{name:'Confirm collection'}).click();
 await watchCard.getByText('Picked up',{exact:true}).waitFor();
 assert.deepEqual((await db.query('SELECT high_value,sensitive FROM found_items WHERE id=$1',[watch])).rows[0],{high_value:true,sensitive:false});
 const unlockPhone=await logItem(house.page,'Phone','Fictional phone '+suffix);
 const phoneGuest=await guestA.newPage();
 await submitClaim(phoneGuest,await fixtureLink(unlockPhone,ada),'Phone with a blue case.');
 const phoneCard=getClaim(await open(front.page,unlockPhone),ada);
 await approve(phoneCard);
 await pickup(phoneCard,'Ada Fictional');
 await phoneCard.getByRole('button',{name:'Confirm collection'}).click();
 await phoneCard.getByText('Picked up',{exact:true}).waitFor();
 assert.equal((await db.query('SELECT demonstrated_unlock FROM claim_handovers WHERE item_id=$1',[unlockPhone])).rows[0].demonstrated_unlock,true);
 ok('front desk approved high-value watch and phone pickup recorded unlock checkbox');
 stage='sensitive log and approval';
 await house.page.goto(base+'/log');
 await house.page.getByLabel('Category').selectOption('Passport');
 await house.page.getByText('Photo uploads are disabled for this category.',{exact:true}).waitFor();
 assert.equal(await house.page.locator('input[type=file]').count(),0);
 assert.equal(await house.page.getByRole('textbox',{name:'Description',exact:true}).count(),0);
 await house.page.getByLabel('Date found').fill('2026-12-10');
 await house.page.getByLabel('Time found').fill('01:00');
 await house.page.getByLabel('Found at').selectOption('lobby');
 const shelf='SAFE-QA-WORKFLOW';
 await house.page.getByLabel('Secure storage reference').fill(shelf);
 await house.page.evaluate(()=>{
  window.originalFormSet=FormData.prototype.set;
  FormData.prototype.set=function(name,value,...rest){
    if(name==='submissionId' && this.get('category')==='Passport')window.originalFormSet.call(this,'photo',new File(['fake'],'fixture.png',{type:'image/png'}));
    return window.originalFormSet.call(this,name,value,...rest);
  };
 });
 await house.page.getByRole('button',{name:'Save item'}).click();
 await house.page.getByRole('alert').getByText(/Photo uploads are disabled/).waitFor();
 await house.page.evaluate(()=>{FormData.prototype.set=window.originalFormSet;});
 await house.page.getByRole('button',{name:'Save item'}).click();
 await house.page.waitForURL(u=>u.searchParams.has('saved'));
 const secureId=new URL(house.page.url()).searchParams.get('saved');
 assert.deepEqual((await db.query('SELECT category, shelf, description, photo_pathname FROM found_items WHERE id=$1',[secureId])).rows[0],
  {category:'Passport',shelf,description:'Held in secure storage.',photo_pathname:null});
 await house.page.goto(base+'/log');
 await house.page.getByLabel('Category').selectOption('Bank card');
 assert.equal(await house.page.locator('input[type=file]').count(),0);
 await house.page.getByLabel('Category').selectOption('Wallet');
 await house.page.getByLabel('Exterior description only').waitFor();
 assert.equal(await house.page.locator('input[type=file]').count(),0);
 await house.page.getByLabel('Exterior description only').fill('Cash and cards inside');
 await house.page.getByRole('button',{name:'Save item'}).click();
 await house.page.getByText(/Describe the wallet’s exterior only/).waitFor();
 ok('passport stored by secure reference, passport and bank-card uploads hidden, and wallet contents rejected');
 const passportEmail=ada;
 await db.query("INSERT INTO lost_reports (guest_name,guest_email,category,lost_on,location,description,matched_item_id,matched_at) VALUES ('Fictional Guest',$1,'Passport','2026-12-09','Lobby','',$2,now())",[passportEmail,secureId]);
 const passportLink=await invite(await open(front.page,secureId),passportEmail);
 await guestPageA.goto(passportLink);
 await guestPageA.getByText(/verify ownership in person/).waitFor();
 assert.equal(await guestPageA.locator('textarea').count(),0);
 await guestPageA.getByRole('button',{name:'Submit claim'}).click();
 await guestPageA.getByText('Claim received',{exact:true}).waitFor();
 const frontPassport=getClaim(await open(front.page,secureId),passportEmail);
 await frontPassport.getByText('Manager approval is required for this item.',{exact:true}).waitFor();
 assert.equal(await frontPassport.getByRole('button',{name:'Approve claim',exact:true}).count(),0);
 const managerPassport=getClaim(await open(manager.page,secureId),passportEmail);
 await approve(managerPassport);
 const passportRelease=getClaim(await open(front.page,secureId),passportEmail);
 await passportRelease.getByRole('button',{name:'Record pickup',exact:true}).waitFor();
 assert.equal(await passportRelease.getByRole('button',{name:'Record shipment',exact:true}).count(),0);
 ok('secure guest claim has no detail input, manager approves it, and only in-person pickup is offered');
 assert.equal(captured.length,3);
 stage='real one-minute hold timer';
 await timerPage.getByRole('link',{name:'Open details for '+minute}).waitFor({timeout:75000});
 ok('real demo command and timer moved eligible item to donation review');
 ok('all provider calls used the local email mock');
}
run().catch(error => {
  console.error("FAILED at " + stage + " (" + error.name + ").");
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (child) child.kill();
  if (mock) mock.close();
  await db?.end().catch(() => {});
});
