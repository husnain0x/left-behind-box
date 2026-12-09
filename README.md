# Left-Behind Box

Left-Behind Box is a local hotel register for lost property. The register uses Neon PostgreSQL to share rooms, guest stays, and found items across browsers. Staff sign in before opening the register. Use fictional guest data for the class demo.

## Publish the classroom demo

Import the private GitHub repository into the [Vercel dashboard](https://vercel.com/new) as a Next.js project. Use the repository root and the `main` branch. Set these values under **Project → Settings → Environment Variables → Production**, then deploy from GitHub. Keep the local rehearsal environment in `.env.local` and the hosted values in Vercel.

| Server setting | Production value |
| --- | --- |
| `DATABASE_URL` | Connection string for the isolated classroom Neon database. |
| `BETTER_AUTH_SECRET` | Fresh random secret for the hosted application. |
| `BETTER_AUTH_URL` | Final HTTPS production origin, for example `https://your-demo.vercel.app`. |
| `BLOB_READ_WRITE_TOKEN` | Token for the classroom’s private Vercel Blob store. |
| `RESEND_API_KEY` | Resend key with sending access. |
| `CLAIM_FROM_EMAIL` | Approved Resend sender address. |
| `CLAIM_BASE_URL` | Exactly the same HTTPS origin as `BETTER_AUTH_URL`. |
| `CLAIM_TEST_RECIPIENT` | One valid approved inbox. The app blocks all sends when this is blank, missing, or invalid. |

Use a fresh Neon database and run `npm.cmd run db:setup` and `npm.cmd run staff:setup` with that database connection and the fresh authentication secret in the setup process. Keep the online staff passwords separate from local passwords. Open the production URL in a browser with no staff or Vercel session to confirm that the public guest route is reachable and the staff routes ask for a login. Use the production domain for email, and turn off Resend click tracking for claim links.

### Three-minute rehearsal

1. **Guest.** Prepare a fictional item with a photo and a stay tied to the approved inbox. From the item details as front desk, send the invitation in advance. On a second device, open the received email and confirm its link starts with the final HTTPS domain followed by `/claim`. Enter one identifying detail on the guest page.
2. **Front desk.** Reopen the item in **Found items**, compare the submitted detail with the staff photo, then choose **Approve claim**. Enter a pickup location and instructions. Leave the approval-email box unchecked for the rehearsal. Choose **Record pickup** and confirm collection with a fictional name.
3. **Manager.** Open **Manager dashboard → Donation review**. Select the separate expired fictional item and show its hold deadline and the available custody actions. Confirm an action only for the fictional record intended for that step.

## Connect Neon and run locally

1. Open your project in the [Neon Console](https://console.neon.tech/). Click **Connect**, select your branch, database, and database role, and copy the PostgreSQL connection string. The project owner role can create the tables and enable `btree_gist`.
2. Create a file named `.env.local` next to this README. In PowerShell, `New-Item .env.local -ItemType File` creates the file if it’s missing, and `notepad .env.local` opens it. Add the line below, replacing the placeholder with the copied connection string, including its SSL options. The file is ignored by Git and read by the server.

```dotenv
DATABASE_URL="<paste the Neon connection string here>"
```

Open PowerShell in this project folder. Next.js requires Node.js 20.9 or newer. Run these commands to use the portable Node.js runtime already installed for this project.

```powershell
$runtime = Join-Path $env:LOCALAPPDATA 'LeftBehindBox/runtime/node-v24.23.0-win-x64'
$env:Path = "$runtime;$env:Path"
```

Install the project dependencies, set up Neon and the staff accounts, and start the development server. Running database setup again keeps existing items and stays and inserts any missing demo rows.

```powershell
npm.cmd ci
npm.cmd run db:setup
npm.cmd run staff:setup
npm.cmd run dev
```

Staff setup prompts for three different passwords of at least 8 characters. Input is hidden, and the passwords are stored as hashes in Neon. The script adds the server’s authentication secret to `.env.local` on first setup. Run `npm.cmd run staff:setup` again whenever you want to set new demo passwords. A password change signs that demo account out of its existing sessions.

Open [the local register](http://127.0.0.1:3000). To run the production version, stop the development server with Ctrl+C, then run `npm.cmd run build` followed by `npm.cmd start`.

## Set up private item photos

1. In the [Vercel dashboard](https://vercel.com/dashboard), open the project's **Storage** tab and choose **Create Database → Blob → Continue**. Choose **Private** access and create the store. You can use the store with the local app.
2. Open the project's environment variables and copy the store's `BLOB_READ_WRITE_TOKEN`. Add it to `.env.local` alongside the existing Neon and staff settings.

```dotenv
BLOB_READ_WRITE_TOKEN="<paste the private Blob token here>"
```

3. Run `npm.cmd run db:setup` and restart the preview. The migration adds nullable photo fields, so older items still open normally.

On **Log an item**, choose one JPEG or PNG up to 4 MB. **Take photo** opens the camera picker on supported phones. You can change or remove the preview before saving. If an upload fails, the form keeps its entries and offers **Retry with photo** and **Save without photo**. A retry uses the original save request, so it can reopen a saved item without creating a second one.

Sign in as another staff member to open the saved photo from the item details. The **Open photo** link still requires a staff session when opened directly.

## Set up guest claim invitations

In Resend, open **API Keys → Create API Key** and choose **Sending access**. For sending to other inboxes, open **Domains**, add a domain you own, publish the DNS records Resend displays, and wait for **Verified**. Use a sender address on that domain. For a local test to the email address on your Resend account, you can use `onboarding@resend.dev`.

Add these settings to `.env.local` and restart the preview.

```dotenv
RESEND_API_KEY="<paste your sending key here>"
CLAIM_FROM_EMAIL="onboarding@resend.dev"
CLAIM_BASE_URL="http://127.0.0.1:3000"
CLAIM_TEST_RECIPIENT="<enter one approved inbox>"
```

Run `npm.cmd run db:setup` to add the claim tables. The loopback link opens on the computer running the local preview. For a guest on another device, use the app’s reachable HTTPS origin as `CLAIM_BASE_URL`. Leave Resend click tracking off for these private links.

In **Guest stays** add a fictional stay with your approved test inbox, then log a room item and select that stay. In the item details, confirm the recipient and choose **Send claim invitation**. Front desk and managers can also match an unlinked room item there. The guest link expires after 24 hours and accepts one claim. After submission, front desk and managers see the guest’s answer under **Awaiting review**. Resend acceptance means the email was queued. Check the Resend email timeline for delivery.

## Review claims and record handover

Run `npm.cmd run db:setup` to add reviews and handovers. Existing submitted claims start at **Awaiting review**.

1. As front desk or manager, open an item with a submitted claim. Compare the guest’s answer with the staff photo, or the recorded description and shelf.
2. Choose **Approve claim** or **Decline claim** and check the item ID and guest name. On approval, enter the guest-facing pickup location and instructions. The app sets a deadline 14 days from the recorded approval and displays it in hotel time.
3. To save the decision without emailing, leave **Send approval email now** unchecked. Use **Send approval email** or **Retry approval email** later if needed. Retrying keeps the original deadline. If a delivery is unconfirmed past the safe retry window, check the Resend history before contacting the guest.
4. After the item actually leaves hotel custody, choose **Record pickup** or **Record shipment**. The app records the staff member and time, and shares shipment tracking on the original guest claim link. The same item can have only one handover.

Previously reviewed links from before the claim workflow migration retain outcome access for 30 days after the latest of the decision, pickup deadline, or handover. New links expire 24 hours after issue. The timestamp in the timeline for older items may be the found time, because their logging time was never stored.

## Manager dashboard and the one-minute demo

Run `npm.cmd run db:setup` to install Part 6. Open [Manager dashboard](http://127.0.0.1:3000/manager) as a manager. Select any count to open its list. **Ready for pickup** includes overdue pickups. **Donation review** only contains items still in custody whose hold has expired and whose claim is absent or declined.

The hotel time zone is **Asia/Karachi**. Earlier item dates are interpreted as the hotel-local times originally entered. The migration sets their hold deadline to 30 calendar days after the recorded found time. Existing pickup deadlines and handover times keep their original timestamps. **Default hold** applies to new logs only. A completed item’s time held ends at handover or donation.

1. Sign in as manager and open **Donation review**.
2. In PowerShell in this project folder with the portable Node.js runtime on your path, run `npm.cmd run demo:holds`. Refresh the dashboard once to load the new records. Each run creates two clearly labeled fictional items and prints their IDs. The normal hold setting stays as it was.
3. Keep the dashboard open. **DEMO — one-minute hold** moves into **Donation review** when its deadline passes. Choose **Extend hold**, enter a future time and a reason, and confirm. It leaves the list.
4. On **DEMO — expired hold for donation**, choose **Record donation**, enter a fictional organization, and confirm the displayed item ID. Open that item from the register to see its **Donated** status and timeline.

## Lost item reports, QR labels, and claim follow-ups

Run `npm.cmd run db:setup` with the intended database before starting this version of the app. The migration preserves the existing private links, claim descriptions, review decisions, and handover records. Fresh claim links last 24 hours from issue. Opening, refreshing, and answering through a link leave its expiry unchanged. Previously reviewed links retain their original outcome access period.

1. **Report and match.** Open **Report a lost item** as a guest. As front desk or manager, open **Lost item reports**, compare the report with the register, and match it to an item. Open that item, choose the report contact, and confirm the recipient before sending a claim invitation.
2. **Label an item.** Open any item as staff and choose **Print QR label**. The label contains the item ID and a link to its staff detail view. A scan on a signed-out phone asks for staff login and then opens the item. Set `BETTER_AUTH_URL` to the address staff devices can reach. The loopback address works for testing on the same computer.
3. **Ask for detail.** Choose **Needs more detail**, write a question, and save it. The guest can reply from the existing link. Use **Issue fresh claim link** if the original expired or the guest needs another email. The reply appears alongside the original description and in the item timeline.
4. **Resolve a dispute.** Each distinct email address can submit one claim per item. A second claimant reopens review and stops release, including when front desk already approved a claim. With the item open, a manager chooses the verified claimant and records why. Only the verified, approved claim can be used for pickup or shipment.
5. **Handle sensitive items.** Use **Passport** or **Bank card** and an internal reference such as `SAFE-A-2`. Staff verify ownership in person, and a manager approves release. Use exterior details for **Wallet**. These categories have photo uploads disabled. For a phone or laptop collected in person, confirm **Guest demonstrated unlock at pickup** without recording the unlock information. Keep PINs, passwords, and document or card numbers out of reports, questions, replies, and staff notes.

## Release flags and manager queues

Run `npm.cmd run db:setup` before starting this version. Migration 009 adds release flags and their history. It carries forward completed handovers and earlier approvals for passport and bank-card claims.

- **High-value** and **Sensitive** are independent controls on **Log an item**. Managers can edit them from the item details while the item is still in custody. The timeline records who changed the flags and who approved release.
- A high-value item requires an approved claim from front desk or a manager. Sensitive items require manager approval, including items with both flags. Upgrading an already approved item to Sensitive pauses pickup and shipment until a manager chooses **Approve sensitive release**. The prior approval and deadline stay in the history. Passports and bank cards always require manager approval and in-person pickup.
- **Disputed** shows items in custody with competing claimants who still need a manager’s selection. The item leaves this queue once a manager verifies an eligible claim, every claim is declined, or the item leaves custody. A new claimant can reopen the dispute.
- **Sensitive** shows sensitive items in custody with an active claim and no effective manager clearance. A case can also appear under **Disputed**. It leaves when the selected claim has manager clearance, all claims are declined, a manager clears the manual flag on an ordinary category, or the item leaves custody.

## Run isolated acceptance checks

Use a freshly created local PostgreSQL database or disposable Neon branch. Connect to it first and verify the database name and server or branch identity. In a separate PowerShell session, set `DATABASE_URL` for that process to the verified test connection. This overrides the project’s `.env.local`. Use a separate `BETTER_AUTH_SECRET`, fictional accounts and stays, and a separate loopback `BETTER_AUTH_URL` and `CLAIM_BASE_URL` for the test server.

```powershell
npm.cmd run test:email
npm.cmd run db:setup
npm.cmd run staff:setup
npm.cmd run lint
npx.cmd --no-install tsc --noEmit
npm.cmd run build
```

Run the email unit test with the project’s portable Node.js 24 runtime. It intercepts the transport and requires zero sends for rejected recipients. For browser checks, use only mock credentials and a transport that captures outgoing Resend messages locally. Set the test server’s `CLAIM_TEST_RECIPIENT` to a single fictional inbox. Use an isolated private Blob store or a mock that serves a fixture photo and blocks provider writes. Run the one-minute hold script from the same test shell. To rehearse a dispute, log two similar items and match both fictional claimants to the same item using separate public reports. In a test with one allowlisted address, provision the second private link as a fixture. Approve the first claim, submit the second, and check both handover actions before and after the manager’s decision.

## Try the three staff roles

Open the local register and use each email with the password you set above. Choose **Sign out** between roles.

| Demo account | Role | What you can do |
| --- | --- | --- |
| `housekeeping@example.com` | Housekeeping | Open the register and log items. Select a room to see guest names and stay times. Opening `/stays` directly shows **Access denied**. |
| `frontdesk@example.com` | Front desk | Use the register and open **Guest stays** to view guest emails and add stays. |
| `manager@example.com` | Manager | Use the register and Guest Stays, copy Part 1 records, and manage holds and donations from Manager dashboard. |

## Copy Part 1 browser records

Sign in as a manager in the same browser profile and at the same address you used for Part 1. The original local preview used `http://127.0.0.1:3000`. When the register finds old records, choose **Copy Part 1 items**. The copy keeps the original records in browser storage. Each copied item receives a database ID and shows its original **Part 1 ID** in the details. Repeating the copy skips records already copied.

## Try the demo

Start with a freshly set up database to reproduce the demo from an empty register. Sign in as front desk or manager to do the Guest Stays step.

1. Choose **Log an item**. Pick **Electronics** and describe a white USB-C charger.
2. Set **Date found** to **9 December 2026** and **Time found** to **11:00 am**, using the hotel’s local time. Choose **Room 204** and enter **Cupboard A, Shelf 2**.
3. Review the two stays. **Ayesha Khan** checked out at **10:00 am** that day, and **Bilal Ahmed** checked in at **2:00 pm**. Select Ayesha and save. On a fresh register, the charger gets ID `LF-0001`.
4. Open the same local address in a private browser window and sign in. Open the charger row and compare the ID, storage shelf, description, and linked stay.
5. Log a second item with **Lobby** as the location. It gets its own ID and its details show **No known guest**.
6. Open **Guest stays**. Try adding fictional guest **Sana Malik** (`sana.malik@example.com`) to **Room 101** from **10 December 2026 at 10:00 am** to **11 December 2026 at 10:00 am**. This start is exactly when Mira Patel checks out. Check that Sana appears when you select Room 101 on **Log an item**. On the Guest Stays page, try adding a different guest in Room 101 from **10 December at 9:30 am** to **10:30 am**. The form should reject the overlapping stay.

## How it works

- `app/login/page.tsx` is the staff login. `lib/auth.ts` configures Better Auth and `lib/staff-session.ts` reads the signed-in user and role on the server. The pages and server actions check those permissions before accessing hotel records.
- `app/page.tsx`, `app/log/page.tsx`, and `app/stays/page.tsx` are the staff screens.
- `lib/database.ts` runs the database queries on the server. An identity sequence gives each saved item a distinct number, even when staff save at the same time.
- `db/schema.sql` defines the tables and prevents stays in the same room from overlapping. A checkout and a new check-in can be at the same time. `db/seed.sql` supplies the three rooms and four fictional stays.
- `db/migrations/003a-staff-auth.sql` adds the authentication tables. Running database setup again keeps the existing hotel records and item IDs.
- `db/migrations/003b-item-photos.sql` adds the private Blob reference and prevents duplicate submissions. Each photo is delivered through the session-checked item photo route, with browser and CDN caching disabled for that response.
- `lib/item-storage.ts` reads the Part 1 browser records for the copy tool.
