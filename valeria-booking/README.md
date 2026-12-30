# Valeria Beauty Space: booking site

Customers book at `/`. Valeria manages everything at `/admin`. It runs on Cloudflare Workers with a D1 database.

## Try it on your computer

Needs Node 22.13 or newer.

```
npm ci
npm run db:local
```

Create a file called `.dev.vars` containing `DEV_OWNER_EMAIL=you@example.com`. This gives you the dashboard locally without signing in. It is ignored on any real address and must never be committed.

```
npm run dev
```

Open http://localhost:8787 and http://localhost:8787/admin.

## First deployment: private staging

Use made-up customers only at this stage.

1. **Sign in and create the database.** The EU setting can only be chosen now, not later.
   ```
   npx wrangler login
   npx wrangler whoami
   npx wrangler d1 create valeria-booking --jurisdiction eu
   ```
   If it offers to edit your configuration for you, say no. Copy the `database_id` it prints into `wrangler.jsonc`, replacing the zeros.
2. **Create the tables.**
   ```
   npm run db:remote
   ```
3. **Test, build and deploy.**
   ```
   npm run deploy
   ```
   The booking page is briefly public at this point. The dashboard refuses everyone until step 5.
4. **Make the whole site private.** In the Cloudflare dashboard open the `valeria-booking` Worker and enable Cloudflare Access for its `workers.dev` address (Settings > Domains & Routes; menus may move). Allow only your email and Valeria's. Copy the AUD tag and team domain it shows.
5. **Tell the app who the owners are.** Each command asks for a value:
   ```
   npx wrangler secret put ACCESS_TEAM_DOMAIN
   npx wrangler secret put ACCESS_AUD
   npx wrangler secret put OWNER_EMAILS
   ```
   `OWNER_EMAILS` takes several addresses separated by commas.
6. **Check it.**
   - In a private window, the site asks you to sign in.
   - Your email opens `/admin`. So does Valeria's.
   - Allow a third email in Access without adding it to `OWNER_EMAILS`. It can open the booking page, but `/admin` must say sign-in is required. Then remove it.

## Going public

Do not do this until the legal details are complete and reviewed, the processor agreement is signed, and Turnstile is on.

1. Create a fresh EU database so no test bookings carry over, and update `database_id`.
2. Add the custom domain to the Worker and set `"workers_dev": false`.
3. Protect **only** the path `/admin` on that domain with an Access application. It must cover `/admin/api` too. Remove any Access setting that covers the whole Worker, or customers will be asked to sign in.
4. Update `ACCESS_AUD` with the new application's tag. If it is wrong, the dashboard refuses everyone rather than letting anyone in.
5. Remove the `X-Robots-Tag` line from `public/_headers` and edit `public/robots.txt` if the site should appear in Google.
6. Repeat the checks above, plus one booking from a phone with no sign-in.

## Backups

- Cloudflare keeps point-in-time history: 7 days on the free plan, 30 on the paid plan. See `npx wrangler d1 time-travel --help`.
- Full copy: `npx wrangler d1 export DB --remote --output backups/DATE.sql`
- Test a copy by loading it into an empty local database: `npx wrangler d1 execute DB --local --persist-to .wrangler/restore --file backups/DATE.sql`
- Valeria can download a copy from Settings. That JSON file is for reading and safekeeping; restore from the SQL file.

Backups contain personal data. The `backups` folder is excluded from Git.

## How it fits together

| Path | Purpose |
|---|---|
| `src/` | The pages (React) |
| `worker/index.ts` | Routes, rate limits and the 15-minute waiting list job |
| `lib/salon.ts` | Booking rules, opening hours and the starting treatment list |
| `lib/salon-api.ts` | Every customer and staff action |
| `lib/access.ts` | Checks the signed Cloudflare Access token |
| `lib/studio-store.ts` | Reads and saves the database |
| `migrations/` | Database tables and the double-booking guard |

- `/api/salon` never has an identity, so staff actions always fail there. Staff actions only work through `/admin/api` with a valid signed token.
- Each change is saved in one transaction with a version check, and a database trigger refuses overlapping appointments, blocks and holds.
- `lib/salon.ts` only seeds a new database. After that, change treatments and hours in the dashboard.
- Never edit an applied migration. Add a new numbered file.

## Optional settings

- `STAFF_ACCESS`: extra staff who see only their own diary, as JSON of email to technician ID, such as `{"ana@example.com":"TECHNICIAN_ID"}`. They also need to be allowed in Access.
- `SALON_WA_*`: automatic WhatsApp sending. It is off, and still needs a Meta business account, approved templates and something to call `/api/notifications/run`.

## Privacy features

- `/privacidad` and `/aviso-legal`, in Spanish and English. Their business details come from Settings > Legal details and privacy in the dashboard. Have a Spanish data protection adviser review the text in `src/legal.tsx`.
- Client data is deleted automatically after a set period (two years by default, changeable in the same place). This runs once a night, between 03:00 and 03:15 UTC.
- One client can be downloaded or deleted from Customers, or deleted by email in Settings. Point-in-time backups keep deleted data for up to 30 more days. Delete old `.sql` and `.json` copies yourself.

## Bot check (Cloudflare Turnstile)

Off until both keys exist. Create a widget in the Cloudflare dashboard under Turnstile for the site's hostname, then add two Worker **Secrets** (not Build variables): `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET`. Add the custom domain to the widget before going public. If the check cannot be verified, the booking is refused.

## Not finished yet

- Automatic reminders: Valeria currently sends them by hand from the WhatsApp page
- Correcting a client's contact details in the dashboard (cancel and rebook for now)
- Changing working hours does not warn about existing appointments that fall outside them
