# Releasing InRaf safely

inraf.com runs from the `main` branch: anything merged into `main` goes live within a minute. All work therefore
happens on `develop` (or a branch off it), is checked on a staging copy, and reaches `main` only when approved.

```
feature branch ─▶ develop ─▶ staging deployment (own database) ─▶ approval ─▶ main ─▶ inraf.com
```

## One-time setup (done by a person, in Vercel and GitHub)

These steps need account access, so they aren't automated. Never paste connection strings or keys into chat.

1. **A separate database for staging.** In Vercel → Storage (Neon), create a second database, e.g. `inraf-staging`.
   It must be empty. Do not copy production data into it: production holds real people's details.
2. **Point Preview deployments at it.** Vercel → shelf-market → Settings → Environment Variables:
   - `DATABASE_URL`: tick **Production** only for the production database; add a second `DATABASE_URL` with the
     staging database and tick **Preview** only. Do the same for `POSTGRES_URL` if it is set.
   - Preview also needs `VITE_BACKEND=api`, `ADMIN_EMAILS` (the team), and `APP_URL` left unset (sign-in links then
     use the preview address). Leave `RESEND_API_KEY` unset on Preview so staging shows sign-in links on screen
     instead of emailing.
   - Do **not** give Preview the `COMPLIANCE_FEED_TOKEN` of production.
3. **Protect `main`.** GitHub → the repository → Settings → Branches → add a rule for `main`: require a pull request
   and require the **`checks`** status check to pass (the job in the "shelf-market checks" workflow).
4. **Backups on the provider side.** In Neon, confirm point-in-time restore is on for the production database and
   note how many days it keeps.

**Status (3 December 2026):**
- Steps 1 and 2 are done. `inraf-staging` (Neon, free plan) is connected to Preview only.
- The production database (`neon-sky-ridge`) serves Production and Development.
- Preview has `VITE_BACKEND=api` and `ADMIN_EMAILS`.
- Every branch pushed to GitHub, `develop` included, now gets a staging deployment on that database.
- `CRON_SECRET` is set in Production.
- Step 3 is not yet in effect: GitHub reports `main` unprotected.
- Step 4: production is on Neon's Free plan, which keeps only a 6-hour restore window (Launch keeps up to 7 days).
  Take a `pnpm db:backup` before every release.

## Built-in safety nets

- **Database labels.** The first time a deployment uses a database, it labels it `production` or `staging`
  (table `deployment_meta`). A preview deployment refuses to run on a production database, and production refuses
  a staging one. A preview pointed at a database that already holds data and has no label also refuses. Local
  development is never blocked.
- **Staging banner.** Preview deployments show an amber "Staging copy" bar. Production never renders it.
- **Feature switches.** New modules ship switched off. Admin → Features turns them on for everyone, and off again
  without a deploy. Nothing a module recorded is deleted when it is switched off.
- **Checks on every change.** GitHub Actions runs type-checks, the tests (including real-database tests on a
  throwaway Postgres) and the production build on every pull request and every push to `develop`/`main`.
- **Frozen contracts.** Tests fail if the text of an already-issued offer would change, or if the compliance feed
  read by the FinCrime OS loses a field. New wording goes into a new agreement template edition.

## Every release

1. `pnpm check` passes locally (type-checks and tests).
2. Merge into `develop`, push, and test on the staging deployment.
3. Take a backup of production: `DATABASE_URL=<production> pnpm db:backup` (writes `backups/…json.gz`, which git
   ignores; it contains personal data, so keep it private and delete old copies).
4. Open a pull request `develop` → `main`; the checks must pass; approve and merge.
5. Check inraf.com: homepage, sign-in, `/api/health`, and the changed pages.
6. Switch new modules on in Admin → Features only once they look right on production.

**If something breaks:** Vercel → Deployments → the previous production deployment → "Promote to Production" puts
the old version back in seconds. Data isn't touched by a rollback. To recover data, use Neon's point-in-time
restore, or load a backup into a new database with the restore tool.

## Backups and the restore drill

```bash
DATABASE_URL=… pnpm db:backup                        # read-only snapshot of every table
TARGET_DATABASE_URL=… pnpm db:restore backups/….gz   # load into an EMPTY scratch database and verify
```

The restore tool refuses a database that already has data and the database the backup came from, then compares
row counts and the marketplace document. Run the drill now and then into a throwaway database (not staging,
which should never hold real people's data).

## Moving the marketplace into tables (Stage 1)

The marketplace is one JSON document in `app_state`, which the site reads. Since Stage 1 every change is also
written record by record into `mkt_*` tables (shops, shelves, makers, contracts, invoices, products, orders,
ledger, …) plus `mkt_history`, which can only be added to. This happens in the same transaction, in a savepoint:
if the copy fails, the marketplace change still saves and the failure shows in Admin → Data copy.

- **Nothing reads the tables yet.** Later stages switch reads over one module at a time, only after the nightly
  check has matched for a good while (aim: 30 days without differences on production).
- **First deploy:** the copy is empty until the first change after the deploy, which writes everything (marked
  `catch-up` in the history). Or press "Check now" in Admin → Data copy, or run `DATABASE_URL=… pnpm db:mirror`.
- **Email alerts:** makers and shop owners are emailed about their rentals (`server/alerts.ts`, rules in `src/lib/alerts.ts`).
  The team (`ADMIN_EMAILS`, once they have signed in) is emailed about what waits for them: shops and contracts to approve,
  reported payments, incidents; new sign-ups and data requests come with the nightly job.
  Needs `RESEND_API_KEY` and `APP_URL`; payment reminders, the daily sales email and retries also need the nightly job (`CRON_SECRET`).
  Set `EMAIL_ALERTS=off` in Vercel and redeploy to stop them all.
- **Nightly check:** Vercel Cron calls `/api/cron/mirror-check` at 03:30 UTC (`vercel.json`). Set `CRON_SECRET` in
  Production first. Differences at the same version are reported, not silently fixed; "Rebuild" (or
  `pnpm db:mirror --repair`) rebuilds the copy from the document, which is never changed.
- **Emergency switch:** `MIRROR_WRITES=off` in Vercel stops the copy; the next check catches it up.
- **History and erasure:** `mkt_history` refuses updates, deletes and truncation. The one exception is blanking a
  record's personal details for an erasure request, which needs `set local inraf.history_redaction = 'on'` and
  must set `redacted_at`. Copies of personal data are also kept in `mkt_history`; include it when answering
  access and erasure requests.

## Stage 2 modules (Lisbon marketplace)

Four modules, each behind its switch in Admin → Features and off until switched on. While a switch is off the
server refuses the module's actions for everyone except the InRaf team, and the team sees the module marked
"Preview", so it can be checked on inraf.com first.

| Switch | What it adds | Where the data lives |
|---|---|---|
| `makerProfiles` | Public brand pages (`/makers`, `/makers/:id`), edited in the maker portal → Brand profile. Product taxonomy in `src/lib/marketplace.ts` (`MAKER_KINDS`). Publishing needs the maker's explicit consent. | `holders[].profile` in the marketplace document; others see it only while published and switched on |
| `map` | Street map in Explore (OpenStreetMap tiles) and "Your shop on the map" in shop settings, where the owner places an exact pin | `shops[].listing.geo` |
| `salesReporting` | The shop reports each month's sales per shelf (owner portal → Orders & sales); the maker confirms or disputes (maker portal → Sales & orders); a disputed month can be corrected | `salesReports` in the document, `mkt_sales_reports` in the table copy |
| `messaging` | Makers write to shops from the shop page; conversations at `/messages`; reported messages in Admin → Messages | Own tables `msg_threads`, `msg_messages`, `msg_reads` (`server/messages.ts`), never in the shared document |

**Before switching on, on the live site:** the Privacy Policy and Terms version `2026-12-01.1` covers all four
modules (drafted 1 December 2026). Have counsel review it first: the changes and open questions are in
[docs/legal-review-2026-12.md](./docs/legal-review-2026-12.md). Then:
- `map`: OpenStreetMap's tile servers are for light use; if traffic grows, switch `TILE_URL` in
  `src/components/street-map.tsx` to a paid tile provider (and update Privacy §4).
- `messaging`: every opening of a conversation by the team is written to the action log. Include messages when
  answering access and erasure requests. Deleting an account deletes its conversations.
- `makerProfiles`: published profiles are public by design. The maker can unpublish at any time.

## Error alerts and visit statistics

- **Error alerts** (`server/errors.ts`): unexpected server errors (500s), crashes in visitors' browsers
  (`src/lib/report-error.ts`) and nightly-check differences are grouped in `app_errors`, listed in Admin → Errors,
  and emailed to `ADMIN_EMAILS` through Resend: the first time a kind appears, when it returns after "Mark fixed",
  and at most once per kind every 6 hours (20 emails a day in total). Messages are stored without email addresses,
  tokens or query strings. Rows older than 6 months are deleted by the nightly cron.
- **Visit statistics:** Vercel Web Analytics (`<Analytics>` in `src/App.tsx`, live mode only), enabled on the
  project. Query strings and fragments are stripped before sending. Vercel → shelf-market → Analytics.

## Tests

```bash
pnpm test                       # all tests; database tests skip without TEST_DATABASE_URL
pnpm test contracts             # only files whose name contains "contracts"
TEST_DATABASE_URL=postgres://…/inraf_test pnpm test db
```

The database tests drop and recreate tables, so they refuse any database whose name doesn't contain `test`.
