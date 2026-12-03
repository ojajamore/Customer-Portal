# Your Voice, Our Shelves

A mobile-first customer feedback system. Shoppers scan a QR code in store and report missing
products, product suggestions, product feedback or their shopping experience. Managers triage
submissions in a dashboard, see demand trends and export reports.

Built to the free stack: **Cloudflare Pages** (public portal), **Tailscale Funnel/Serve**
(public API and private admin), **Strapi 5 + PostgreSQL** on the provided Windows 11 PC in Docker.
No owned domain, no recurring spend.

> **Data-loss warning — read before touching Docker.** Never run
> `docker compose down -v`, and never use Docker Desktop *Reset / Clean / Purge data*.
> Both destroy `yvos_postgres_data` (all submissions) and `yvos_private_uploads`
> (all shopper images). Use `docker compose down` without `-v`, or `docker compose stop`.
> Other projects' containers (for example `payguard-*`, `ojaja-ops-*`) share this Docker
> daemon and are not part of this stack — never remove their volumes or reset Docker to
> fix this one.

- Full design: [`Technical_Design_Document.md`](Technical_Design_Document.md)
- Task plan: [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) (341 tasks, ≤10 min each)
- Sprint board: open [`sprint-board.html`](sprint-board.html) in a browser
- Decisions: [`plan/DECISIONS.md`](plan/DECISIONS.md)
- Production readiness: [`PRODUCTION_CHECKLIST.md`](PRODUCTION_CHECKLIST.md)
- Host migration: [`migrations/HOST_MIGRATION_RUNBOOK.md`](migrations/HOST_MIGRATION_RUNBOOK.md)

---

## Addresses

| What | Address | Reachable from |
|---|---|---|
| Public portal | `https://<project>.pages.dev` | Anyone on the internet |
| Public API (browser) | `https://<project>.pages.dev/api/*` | Anyone on the internet |
| Public API upstream | `https://<tailnet-host>` (Tailscale Funnel, 443) | Pages Function proxy only |
| Admin dashboard | `https://<tailnet-host>:8443` (Tailscale Serve) | Tailnet members only |
| Strapi admin panel | `http://localhost:1337/admin` | This PC only — never tunnelled |
| Gateway (local) | `http://127.0.0.1:8090` public, `http://127.0.0.1:8091` admin | This PC only (host 8080 is used by another stack; AD-12) |

The browser calls the public API through a same-origin Cloudflare Pages Function at
`/api/*`. The function proxies to Tailscale Funnel server-side; this avoids browser
Private Network Access blocks when the Tailnet host resolves to a private address.
The upstream exposes **exactly two routes**: `POST /api/public/submissions` and
`GET /api/public/categories`. Everything else is 404 at the gateway.

---

## Repository layout

```
contracts/        submission-rules.json  — enums + validation matrix (single source of truth)
backend/          Strapi 5 API, custom controllers, image pipeline, cron jobs
customer/         Vite + React public portal  → Cloudflare Pages
customer/functions/ Pages Function proxy for same-origin /api/* calls
admin/            Vite + React + Refine dashboard (built into the gateway image)
gateway/          Nginx: route allow-lists, rate limits, security headers, admin SPA
scripts/          new-env.ps1, backup.ps1, restore.ps1, smoke-test.ps1, gateway-matrix-test.ps1
plan/             tasks.json (source of truth), generator, decisions
migrations/       host-move runbook and migration evidence planning
spikes/           throwaway probes from Sprint 1 (never deployed)
backups/          git-ignored local backup copies
```

---

## Prerequisites

- Windows 11 with Docker Desktop (Linux containers) running
- Node.js on the host, for the frontend toolchains and `wrangler`
- Tailscale installed and signed in with the store-owned identity (see [`migrations/HOST_MIGRATION_RUNBOOK.md`](migrations/HOST_MIGRATION_RUNBOOK.md))
- A Cloudflare account (free) with a Pages project and a Turnstile widget

Current host status is recorded in [`plan/DECISIONS.md`](plan/DECISIONS.md) §3.

---

## Commands

```powershell
docker compose config                 # validate configuration
docker compose up -d --build          # build and start
docker compose ps                     # status
docker compose logs -f strapi         # follow one service
docker compose restart gateway        # restart one service
.\scripts\backup.ps1                  # backup now
.\scripts\backup.ps1 -ListUploads     # list files in the newest uploads archive
.\scripts\smoke-test.ps1              # end-to-end health check
.\scripts\gateway-matrix-test.ps1     # prove the route allow-lists
.\scripts\restore.ps1 -Drill          # print the restore drill procedure, no changes
```

Local development:

```powershell
cd customer; npm run dev              # portal  (Vite prints the URL)
cd admin;    npm run dev              # admin   (Vite prints the URL)
```

Deploy the customer portal to Cloudflare Pages. `VITE_TURNSTILE_SITE_KEY` is
build-time; the API upstream is a Pages secret read by `functions/api/[[path]].ts`:

```powershell
cd customer
'https://<NEW_TAILNET_HOST>' | npx wrangler pages secret put API_UPSTREAM_ORIGIN --project-name yvos-feedback
$env:VITE_API_ORIGIN = ''
$env:VITE_TURNSTILE_SITE_KEY = '0x4AAAAAAGC9qmN6Y1gFIyZs'
npm ci
npm run build
npx wrangler pages deploy dist --project-name yvos-feedback --branch main
```

Replace `<NEW_TAILNET_HOST>` with the dedicated Tailscale hostname recorded in [`migrations/HOST_MIGRATION_RUNBOOK.md`](migrations/HOST_MIGRATION_RUNBOOK.md). Use `--commit-dirty true` when deploying an uncommitted working tree. The current
build is deployed as `91d8da86.yvos-feedback.pages.dev` with assets
`index-DAvWzqHN.js` and `index-CwOBnu-b.css`. Rebuild the gateway after admin changes:
`docker compose up -d --build gateway`.

Leave `VITE_API_ORIGIN` empty in production so browser calls stay same-origin. Local
`npm run dev` defaults to `http://127.0.0.1:8090`.

Validate the shared contract after editing `contracts/submission-rules.json`:

```powershell
node scripts/validate-contracts.mjs   # no npm install needed; exits 1 on drift from the TDD
```

Generate the in-store QR code from `scripts/qr-placements.json`. The code opens
the portal with its validated `poster` src tag, and the printed URL is recorded in
`qr-codes\manifest.json`:

```powershell
node scripts/generate-qr.mjs          # writes qr-codes/*.svg and manifest.json
node scripts/generate-qr.mjs --force  # reprint after changing origin or tags
```

The generator reads `PORTAL_ORIGIN` from `.env`; a tailnet rename does not change
the shopper URL, but reprint if the Pages origin or placement tags change.

The in-store shelf-strip posters are:

- `posters\design_gilded-signal_in-store-shelf-strip-poster_20261201_100x35mm.pdf` —
  set 1, seven 100x35mm pages, one per feedback message.
- `posters\design_gilded-signal_in-store-shelf-strip-poster_20261201_100x35mm_set2.pdf` —
  set 2, sixteen 100x35mm pages, one per leftover feedback message.

Both use the `poster` QR entry point. Design rationale is in
`posters\DESIGN_PHILOSOPHY_SHELF_STRIP.md`.

For the price-placement holder, print the portrait 16-up sheets at 100% on the
205x295mm custom-A4 page; the strips are upright, so nothing needs rotating after
cutting. Each page fits sixteen 100x35mm strips in two columns by eight rows.

- `posters\design_gilded-signal_in-store-shelf-strip-poster_20261201_100x35mm_16up-portrait-set1.pdf`
- `posters\design_gilded-signal_in-store-shelf-strip-poster_20261201_100x35mm_16up-portrait-set2.pdf`

The generic A5 version is `posters\design_evergreen_in-store-privacy-poster_20261201_a5.pdf`.

The launch-sprint record is `pilot\PILOT_RUNBOOK.md`. Final category sign-off is
`pilot\final-categories.json`; the provisional migration-decision invite is
`pilot\post-pilot-migration.ics`. T325–T332 remain blocked on the real drills and
launch evidence listed in the runbook.

Regenerate the plan and board after editing `plan/tasks.json`:

```powershell
node plan/generate.mjs
```

---

## ⚠ Forbidden commands

```
docker compose down -v                 # deletes yvos_postgres_data and yvos_private_uploads
Docker Desktop → Troubleshoot → Reset / Clean / Purge data    # same destruction
```

Neither is ever part of a normal deploy. Use `docker compose stop`, or `up -d` to roll forward.

---

## Backup and restore runbook

Run from the repository root in PowerShell. `$ErrorActionPreference = 'Stop'` is set by every
script; a failed command stops the run and is logged.

**Backup.** Run `.\scripts\backup.ps1` (also do this before every deployment). It creates
`backups\db-<local-stamp>.dump`, `backups\uploads-<local-stamp>.tar.gz` and appends UTC/local
timestamps, dump size, archive entry count and prune decisions to `backups\backup.log`. The
dump is taken with `pg_dump -Fc` inside `yvos-postgres`; its table list is verified before the
uploads volume is archived read-only. Local copies older than 14 days are pruned; the log and
the current run's files are kept. Use `.\scripts\backup.ps1 -ListUploads` to list the files in
the newest uploads archive.

**Offsite skip.** The script copies this run's two files to the encrypted rclone remote
`r2crypt:yvos-backups` only when the `rclone` executable and the `r2crypt:` remote are both
available. Otherwise it logs `SKIP offsite` with the setup instruction and still succeeds. To
fix the gap, configure a crypt remote named `r2crypt` over the private R2 bucket
`yvos-backups`, then rerun the backup and confirm the remote listing in `backup.log`.

**Schedule.** In an elevated PowerShell run `.\scripts\install-backup-task.ps1` to register
`YourVoiceOurShelves-Backup`, a nightly 02:00 task that only runs `scripts/backup.ps1`. When
not elevated it prints the exact command to rerun and registers nothing.

**Restore.** Pick a matching dump/archive pair from the same stamp. The restore command is
destructive to live database state, so it requires an explicit flag:
`.\scripts\restore.ps1 -Dump backups\db-<stamp>.dump -Uploads backups\uploads-<stamp>.tar.gz -ConfirmRestore`.
Without `-ConfirmRestore`, or with `-Drill`, it prints the procedure and makes no changes.
With the flag it verifies `yvos-postgres` is running, stops only `strapi` and `gateway`,
restores the dump with `pg_restore --clean --if-exists`, overlays the uploads archive into
`yvos_private_uploads`, restarts `strapi` and `gateway`, then runs `.\scripts\smoke-test.ps1`.
The smoke test uses only safe public routes (`/healthz`, `/api/public/categories`, a
submissions preflight, local Strapi `/_health`) and the manager gateway route with a
non-secret identity header; an unauthenticated `401`/`403` there is a pass. Run
`.\scripts\smoke-test.ps1` separately after any deployment.

**Drill.** `.\scripts\restore.ps1 -Drill` prints the step-by-step drill and the suggested log
path `backups\restore-drill-<stamp>.md`; it never runs a restore. Record start/end time, each
step's result and anything missing in that log. The full live restore drill has **not** been
run and is pending user approval; do not point a drill at live data without that approval.

**Forbidden during backup, restore or drill:** `docker compose down -v`, Docker Desktop
Troubleshoot → Reset / Clean / Purge data, and removing `yvos_postgres_data` or
`yvos_private_uploads`. Other projects share this Docker daemon; leave their containers and
volumes alone.

---

## Operations, alerts and security checks

**Deploy.** Run `.\scripts\deploy.ps1` from the repository root. It validates
`docker compose config -q`, takes a backup, rebuilds, brings the stack up with
`up -d`, then runs the smoke test. It never runs `docker compose down -v`.

**Smoke test.** `.\scripts\smoke-test.ps1` always checks health, categories,
the submissions preflight, local Strapi health and the manager gateway route.
For the full submission and image round trip, set `SMOKE_TEST_TOKEN`,
`SMOKE_MANAGER_EMAIL` and `SMOKE_MANAGER_PASSWORD` first. The mutation check
posts directly to loopback Strapi so the smoke token is accepted only from the
local machine; `SMOKE_TEST_MODE` must stay `false` on any externally reachable
deployment. The check re-encodes a tiny PNG, verifies the returned WebP, then
marks the row as spam and deletes the image.

**Alerts.** Urgent food-safety mail is sent through the `SMTP_*`,
`ALERT_EMAIL_FROM` and `ALERT_EMAIL_TO` values. The daily digest is disabled by
default; set `DAILY_DIGEST_ENABLED=true` together with optional
`DAILY_DIGEST_SCHEDULE` and `DAILY_DIGEST_LOOKBACK_HOURS` to enable it. Both mail
paths contain reference, type and priority metadata only, never customer free
text.

**Host and disk monitors.** `.\scripts\host-alert.ps1` checks Tailscale, funnel,
serve, container health and the public health route; install it with
`.\scripts\install-host-alert-task.ps1`. `.\scripts\disk-monitor.ps1` checks the
upload volume at 70% of `DISK_BUDGET_MB` or filesystem usage; install it with
`.\scripts\install-disk-monitor-task.ps1`. Both deduplicate alerts through state
files under `backups\` and support explicit test/override flags. An external
uptime monitor still has to be configured outside this repository against the
public categories URL.

**Log review.** Run `.\scripts\check-logs.ps1` to inspect the last five minutes
of gateway and Strapi logs for redaction-test markers or IP addresses and write a
dated review under `backups\`; use `-All` for the full retained history. Nginx
uses the anonymous access format and `error_log` at `crit`;
Strapi uses a local redacted logger that records only method, path, duration and
status.

**Image pinning.** `docker compose config --images` shows the pinned Postgres
digest. Strapi and gateway are built locally from Dockerfiles whose base images
are pinned by digest. Backup, restore and disk-monitor helper containers use the
pinned `alpine:3.22` digest.

**Security review.** `plan/SECURITY_REVIEW.md` maps TDD §16 controls to
implemented or accepted-risk evidence. CORS is limited to `PORTAL_ORIGIN`; the
admin UI calls the gateway on its own origin, so no tailnet CORS origin is
needed. Post-redeploy preflight checks returned `204` with
`Access-Control-Allow-Origin: https://yvos-feedback.pages.dev` for Pages and no
allow-origin for another origin. Post-redeploy HEAD checks on public and admin
routes returned `x-powered-by: ABSENT`. Access tokens are configured for 600
seconds; live expiry observation still needs a manager login fixture. `D3` is
closed on NDPA 2023 plus GAID 2025 with NDPC as regulator; evidence is in
`plan/NIGERIA_DATA_PROTECTION_RESEARCH.md`.

**Load test.** `.\scripts\run-submit-burst.ps1` runs the local k6 burst against
the public listener with a dummy Turnstile token and writes
`backups\submit-burst-summary.json`. It asserts that at least one request
receives 429 and that no request receives 5xx; the latest local run recorded
`total: 20`, `429: 13`, `403: 7`, `5xx: 0`. Tune the Nginx limits only with real
traffic and NAT observations.

---

## Status

Sprint **S12 — Pilot launch**. See `IMPLEMENTATION_PLAN.md` §3 for the plan.
