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
- Task plan: [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) (332 tasks, ≤10 min each)
- Sprint board: open [`sprint-board.html`](sprint-board.html) in a browser
- Decisions: [`plan/DECISIONS.md`](plan/DECISIONS.md)

---

## Addresses

| What | Address | Reachable from |
|---|---|---|
| Public portal | `https://<project>.pages.dev` | Anyone on the internet |
| Public API | `https://<tailnet-host>` (Tailscale Funnel, 443) | Anyone on the internet |
| Admin dashboard | `https://<tailnet-host>:8443` (Tailscale Serve) | Tailnet members only |
| Strapi admin panel | `http://localhost:1337/admin` | This PC only — never tunnelled |
| Gateway (local) | `http://127.0.0.1:8090` public, `http://127.0.0.1:8091` admin | This PC only (host 8080 is used by another stack; AD-12) |

The public API exposes **exactly two routes**: `POST /api/public/submissions` and
`GET /api/public/categories`. Everything else is 404 at the gateway.

---

## Repository layout

```
contracts/        submission-rules.json  — enums + validation matrix (single source of truth)
backend/          Strapi 5 API, custom controllers, image pipeline, cron jobs
customer/         Vite + React public portal  → Cloudflare Pages
admin/            Vite + React + Refine dashboard (built into the gateway image)
gateway/          Nginx: route allow-lists, rate limits, security headers, admin SPA
scripts/          new-env.ps1, backup.ps1, restore.ps1, smoke-test.ps1, gateway-matrix-test.ps1
plan/             tasks.json (source of truth), generator, decisions
spikes/           throwaway probes from Sprint 1 (never deployed)
backups/          git-ignored local backup copies
```

---

## Prerequisites

- Windows 11 with Docker Desktop (Linux containers) running
- Node.js on the host, for the frontend toolchains and `wrangler`
- Tailscale installed and signed in (free personal plan)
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
.\scripts\smoke-test.ps1              # end-to-end health check
.\scripts\gateway-matrix-test.ps1     # prove the route allow-lists
```

Local development:

```powershell
cd customer; npm run dev              # portal  (Vite prints the URL)
cd admin;    npm run dev              # admin   (Vite prints the URL)
```

Validate the shared contract after editing `contracts/submission-rules.json`:

```powershell
node scripts/validate-contracts.mjs   # no npm install needed; exits 1 on drift from the TDD
```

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

## Status

Sprint **S0 — free-stack baseline**. See `IMPLEMENTATION_PLAN.md` §3 for what is next.
