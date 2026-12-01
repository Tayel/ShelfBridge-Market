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
   and require the **shelf-market checks** status check to pass.
4. **Backups on the provider side.** In Neon, confirm point-in-time restore is on for the production database and
   note how many days it keeps.

Until step 2 is done, **don't push any branch other than `main` or `develop` to GitHub**: Vercel would build a
preview with whatever `DATABASE_URL` Preview has today. The app also protects against this itself (below), but
don't rely on that alone.

`develop` itself is safe to push: `vercel.json` has `git.deploymentEnabled.develop = false`, so Vercel builds
nothing from it and GitHub only runs the checks. **Once step 2 is done**, remove that `git` block so `develop`
gets its staging deployment.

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

## Tests

```bash
pnpm test                       # all tests; database tests skip without TEST_DATABASE_URL
pnpm test contracts             # only files whose name contains "contracts"
TEST_DATABASE_URL=postgres://…/inraf_test pnpm test db
```

The database tests drop and recreate tables, so they refuse any database whose name doesn't contain `test`.
