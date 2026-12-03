# Host migration runbook — Your Voice, Our Shelves

Use this runbook to move the live pilot from the current laptop to a new Windows 11 host without losing submissions, shopper images or printed-QR compatibility. This file lives at `migrations\HOST_MIGRATION_RUNBOOK.md`. Work top to bottom; do not skip §5.1 or §7. Fill identity/owner placeholders before starting; `<STAMP>`, `<DRILL_STAMP>` and record values are filled when they are produced. `<VAULT>` means a store-approved encrypted store that can hold both credentials and transfer files.

## 0. Start here — recommended transfer method

**Short answer: yes, push to a private GitHub repository first, then clone on the new PC. That is not an absurd idea — it is the cleanest way to move code.** It is not sufficient by itself: Git does not carry `.env`, `backups\`, Docker volumes, Tailscale/Cloudflare credentials or your shell login state. Use GitHub for code and docs; use the encrypted vault/transfer method for secrets and backups.

| Put in the private GitHub repo | Never put in GitHub | Transfer separately through `<VAULT>` / encrypted USB |
|---|---|---|
| Source code, `docker-compose.yml`, Dockerfiles, scripts, contracts, tests, `qr-codes\`, `posters\`, `.assets\`, `pilot\`, `migrations\`, `PRODUCTION_CHECKLIST.md`, README and design docs | `.env`, `backups\`, `*.dump`, `*.tar.gz`, API tokens, SMTP passwords, Strapi admin passwords, Tailscale keys, Cloudflare tokens, `.wrangler\auth.json` | Exact `.env`, matched `db-<STAMP>.dump` + `uploads-<STAMP>.tar.gz`, Strapi admin credential record, Cloudflare/Wrangler credential record, store-owned Tailscale/Windows credentials |

The new PC therefore does **two** things: `git clone` the code, then receive the private files. It must not run `scripts\new-env.ps1`, because this is the same environment being moved, not a fresh deployment.

### 0.1 Phase map

Do these phases in order. Each phase has a hard stop; if a box fails, fix it before moving on.

| Phase | Sections | Done when |
|---|---|---|
| A. Prepare accounts and the private repo | §1, §2 | Store-owned accounts exist; `rclone` works on both PCs; all code/docs are committed and pushed; `.env` and backups are confirmed ignored. |
| B. Freeze and back up the old PC | §3 | Writes are stopped, a matched post-freeze backup pair exists, hashes are recorded, old volumes remain intact. |
| C. Build the new host | §4 | Code cloned, `.env` restored, backup pair verified, containers up, data restored, local checks pass, scheduled tasks installed. |
| D. Cut traffic over | §5 | Restore drill passed on the new PC, Tailscale listeners moved, Pages upstream repointed, managers updated, go/no-go signed. |
| E. Hand over and retire the old PC | §6 | Successor can operate the system unaided, docs updated, old PC retained as cold standby until approved. |
| F. Prove and recover | §7 | Every placeholder, evidence row and rollback branch is filled; any incident followed the listed branch. |

### 0.2 Hard stops

Stop immediately if any of these happens:

- A hash of `.env`, the dump or the uploads archive does not match the old-PC hash.
- `docker compose down -v` or Docker Desktop **Troubleshoot → Reset / Clean / Purge data** is suggested.
- `backups\backup.log` says `SKIP offsite` at cutover time.
- Both hosts are running `strapi`/`gateway` or owning Tailscale `443`/`8443` without an approved rollback.
- A personal account is still required to operate the system after handover.

## 1. Decisions and invariants

Read this before touching either machine. These decisions are fixed for this move.

| # | Decision / invariant | Why it matters |
|---|---|---|
| 1 | This is a **move of one live environment**, not a second deployment. Carry the existing `.env` across; do **not** run `scripts\new-env.ps1` on the new PC. | New secrets would break database access, Strapi cookies/tokens, Turnstile verification and alert mail. |
| 2 | Keep the Cloudflare Pages project `yvos-feedback` and origin `https://yvos-feedback.pages.dev`. | Printed posters and `qr-codes\manifest.json` point at this origin. Changing it means regenerating and reprinting every QR code. |
| 3 | The new host uses a **dedicated non-personal Tailscale identity**: `<SERVICE_EMAIL>` is its login, `<SERVICE_TAILSCALE_NAME>` is its machine name, and `<NEW_TAILNET_HOST>` is its full `*.ts.net` hostname. Never the personal `mo-lenovo` login or node. | The system must survive your resignation without depending on personal credentials. |
| 4 | Only **one** host owns the public Funnel on `443` and the admin Serve on `8443` at a time. | Two nodes advertising the same service cause confusing 404/403 failures; §5.2 transfers ownership explicitly. |
| 5 | Strapi's own `/admin` stays loopback-only at `http://localhost:1337/admin`. Never tunnel it. | The manager UI at `https://<NEW_TAILNET_HOST>:8443` is the supported daily surface; raw CMS access is a super-admin tool. |
| 6 | All live data lives in two named Docker volumes: `yvos_postgres_data` and `yvos_private_uploads`. | Code copies alone lose every submission and shopper image. |
| 7 | Never run `docker compose down -v` or Docker Desktop **Troubleshoot → Reset / Clean / Purge data**. | Both delete the two volumes in row 6. Other projects share the same Docker daemon. |
| 8 | The old PC stays powered on and data-frozen until §5.5; then it becomes a powered-off/disconnected **cold standby** until `<STANDBY_PERIOD>` ends and `<SUCCESSOR>` signs off. Do not run both stacks except an approved §7.1 rollback. | It preserves a fallback while preventing two writers/two listeners. |
| 9 | The approved restore drill is performed on the **new PC**, using the migrated dump/upload pair. | `PRODUCTION_CHECKLIST.md` T329 cannot be waived and must be evidenced on the host that will remain. |
| 10 | Record every hostname, account, stamp, timestamp and verification result in §7. | Handover needs proof, not memory. |

Fill these placeholders before starting:

- `<SERVICE_TAILSCALE_NAME>` — dedicated Tailscale machine name for the new host.
- `<SERVICE_EMAIL>` — dedicated Tailscale login/email used for manager access.
- `<MANAGER_EMAIL_LIST>` — value for `MANAGER_EMAILS` in `.env`; keep it service-owned, not personal.
- `<NEW_TAILNET_HOST>` — full `*.ts.net` hostname of the new host.
- `<STAMP>` is produced in §3.3 and filled then; `<DRILL_STAMP>` is produced in §5.1.

## 2. Accounts, registrations and installs

Do the account/cloud setup before §3 freezes the stack. §2.3 is explicitly run on the old PC. Every account below must be **store-owned**, not tied to your personal identity.

### 2.1 Accounts and ownership

| Item | Action | Owner to record in §7 |
|---|---|---|
| Tailscale | Create a store-owned Tailscale account/team. Enable MFA. Log the new node in as `<SERVICE_EMAIL>`, name that node `<SERVICE_TAILSCALE_NAME>`, and record its full `<NEW_TAILNET_HOST>`. Invite every manager with a non-personal login where possible. | `<TAILSCALE_ADMIN>` |
| Tailscale permissions | In the admin console, enable HTTPS certificates and grant the new node the Funnel capability. Confirm managers can reach the tailnet. | `<TAILSCALE_ADMIN>` |
| Cloudflare | Use a store-owned account. Keep project `yvos-feedback`, Turnstile widget and Pages origin `https://yvos-feedback.pages.dev`. If the current account is personal, transfer ownership or create a store-owned account and move the project before cutover; verify the origin is still identical afterwards, or stop and follow invariant 2. | `<CLOUDFLARE_OWNER>` |
| Cloudflare deploy credential | Create an API token scoped to Pages edit for `yvos-feedback`. Store it in the vault; do not commit it. `wrangler login` is acceptable for a one-off, but a named token is better for handover. | `<CLOUDFLARE_OWNER>` |
| Git | This repository currently has **no remote**. Create a store-owned **private** remote `<REPO_URL>`; §2.3 adds it to the old repo and pushes all source and documentation, including untracked `posters\`, `pilot\`, `migrations\`, `.assets\`, `PRODUCTION_CHECKLIST.md`, the moved `migrations\HOST_MIGRATION_RUNBOOK.md` and any untracked source files. Never push `.env`, `backups\`, `*.dump`, `*.tar.gz` or credentials. The new PC clones this repo in §4.1. | `<REPO_OWNER>` |
| Windows | Create a dedicated local Windows account `<SERVICE_WINDOWS_USER>` on the new PC for the scheduled tasks. It must be able to sign in at logon and run Docker Desktop. | `<WINDOWS_ADMIN>` |
| SMTP/alerts | Use a store-owned mailbox for `SMTP_USER`, `ALERT_EMAIL_FROM` and `ALERT_EMAIL_TO`. If the current values are personal, replace them deliberately during cutover and observe a test alert. | `<ALERT_OWNER>` |
| Uptime monitor | Configure `<UPTIME_MONITOR>` to watch the portal root and `https://yvos-feedback.pages.dev/api/public/categories`. If it supports submissions, use a preflight/OPTIONS check that cannot create a row; never submit real test data through the monitor. Route alerts to a store-owned channel. | `<MONITOR_OWNER>` |
| Credential vault | Put all of the above, plus Strapi admin credentials, the Cloudflare token, a copy of the transferred `.env` and the `<STAMP>` backup pair, in `<VAULT>`. Name a primary owner and a resignation successor. | `<VAULT_OWNER>` |

### 2.2 Software to install on the new PC

1. **Windows 11** with the latest updates. Sign in as `<SERVICE_WINDOWS_USER>`.
2. **Docker Desktop** with Linux containers. Start it once and accept the licence. Record the licence position: `PRODUCTION_CHECKLIST.md` D10 allows test-only pilot use and requires reassessment before commercial use.
3. **Node.js 22.x** — the packages require `>=22 <=26`. Verify:
   ```powershell
   node --version
   npm --version
   ```
4. **Tailscale client** — sign in as `<SERVICE_EMAIL>`, confirm `tailscale status` shows `<SERVICE_TAILSCALE_NAME>` with a `100.x` address.
5. **Git** — verify `git --version`. After §2.3, the new PC clones the store-owned private repo from `<REPO_URL>`. A clone is intentional: it gives a clean, versioned copy of code and documentation. It will **not** include `.env`, `backups\`, Docker volumes or credentials; those arrive separately in §3.4 and §4.1. Do not treat a clone as the complete migration.
6. **Cloudflare Wrangler** — installed per-project via `customer\package.json`; verify with `npx wrangler --version` from `customer\`.
7. **rclone** — install and configure an encrypted remote named `r2crypt` whose storage path is `<R2_BUCKET>` (current path: `yvos-backups`) on **both** the old PC and the new PC. Verify on each:
   ```powershell
   rclone listremotes
   rclone ls r2crypt:<R2_BUCKET>
   ```
   Do not proceed to §3 if either PC fails this check.
8. **PowerShell execution policy** — the installer scripts use `-ExecutionPolicy Bypass`; no global policy change is required. If a direct `.\scripts\*.ps1` call is blocked, run it as `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\<script>.ps1` instead.

### 2.3 Push the code to the private repo

Run these on the **current/old PC** before §3 freezes the stack. Do not commit now if you are only reading; execute when the cutover is approved.

0. Create the store-owned **private** repo before touching the old PC. Use the store GitHub account, enable MFA, add `<SUCCESSOR>` as an owner/admin, and do **not** initialize it with a README, `.gitignore` or licence. If a remote already exists, confirm it is store-owned and private, not a personal repo. Record `<REPO_URL>` and `<REPO_OWNER>` in §7.2.

1. Confirm the repo root and the current branch:

   ```powershell
   cd C:\source\repos\Customer-Portal
   git status --short --branch
   git branch --show-current
   ```

2. Add the store-owned private remote. If `git remote -v` already shows `origin`, skip the `remote add` line:

   ```powershell
   git remote -v
   git remote add origin <REPO_URL>
   ```

3. Prove that secrets and data are ignored before staging anything:

   ```powershell
   git check-ignore -v .env backups backups\backup.log
   git status --short --ignored | Select-String -Pattern '\.env|backups|\.dump|\.tar\.gz'
   ```

   Expected: `.env` and `backups\` are listed as ignored. If any of them appear as untracked or modified, stop and fix `.gitignore`.

4. Stage all code and documentation, including the moved migration folder and previously untracked work:

   ```powershell
   git add -A
   git status --short
   git diff --cached --name-only
   ```

5. Read the staged file list. It must contain `migrations\HOST_MIGRATION_RUNBOOK.md`, `pilot\`, `posters\`, `.assets\`, `PRODUCTION_CHECKLIST.md` and the source files, but **must not** contain `.env`, `backups\`, `*.dump` or `*.tar.gz`. If it does, unstage with `git restore --staged <path>`, fix `.gitignore`, and return to step 3.

6. Commit and push:

   ```powershell
   git commit -m "Capture pilot state before host migration"
   git push -u origin main
   git status --short --branch
   git log -1 --oneline
   ```

   Expected final status: clean working tree. Record the commit SHA in §7.3.

7. Install/check project dependencies and validate the code that was just pushed:

   ```powershell
   npm --prefix backend ci
   npm --prefix admin ci
   npm --prefix customer ci
   node scripts/validate-contracts.mjs
   docker compose config -q
   ```

`git add -A` must not stage `.env`, `backups\` or any `*.dump` / `*.tar.gz`; they are git-ignored. If `git status` shows them, stop and fix `.gitignore` before committing.

### 2.4 Final account check

Before leaving this section, confirm all of these are true:

- [ ] No personal Tailscale, Cloudflare, GitHub or SMTP credential is required to operate the system.
- [ ] `<SERVICE_TAILSCALE_NAME>` is connected and appears in `tailscale status`.
- [ ] Cloudflare Pages/Turnstile ownership is recorded and the token is in `<VAULT>`.
- [ ] The repository has a store-owned remote and a clean working tree.
- [ ] `rclone` can list `<R2_BUCKET>` through `r2crypt` on both PCs.
- [ ] Docker Desktop, Node 22 and Wrangler report working versions.

## 3. Old PC — freeze, back up and package

Do this at the start of the agreed low-traffic window `<CUTOVER_WINDOW>`. Posters can stay on the wall, but submissions will briefly fail while the old gateway is stopped.

### 3.1 Record the source state

From the repository root on the old PC:

```powershell
git rev-parse HEAD
git status --short --branch
docker compose ps
docker compose config --images
cd customer
npx wrangler pages deployments list --project-name yvos-feedback
cd ..
tailscale serve status
tailscale funnel status
```

Save the output into §7. Do not remove any containers or volumes while doing this. Other projects share this Docker daemon.

### 3.2 Freeze writes

```powershell
docker compose stop strapi gateway
docker compose ps
```

Expected: `yvos-postgres` is still running; `yvos-strapi` and `yvos-gateway` are stopped. This stops new submissions, manager edits, image uploads and cron work, while leaving Postgres available for `pg_dump`.

If a recent backup already exists, keep it as a secondary fallback. Still take one final post-freeze pair in the next step — that is the pair the new PC will restore.

### 3.3 Back up the live data

```powershell
.\scripts\backup.ps1
.\scripts\backup.ps1 -ListUploads
```

Confirm:

- [ ] One new `db-<STAMP>.dump` and one `uploads-<STAMP>.tar.gz` exist with the **same** `<STAMP>`.
- [ ] `backup.log` says `Dump listing verified` and `Backup complete`.
- [ ] `-ListUploads` shows the expected shopper images.
- [ ] `backup.log` says `Offsite copy verified`. If it says `SKIP offsite`, stop and fix `r2crypt` from §2 before cutover.

Never run `docker compose down -v` or Docker Desktop **Troubleshoot → Reset / Clean / Purge data**.

### 3.4 Package the private files for the new PC

Because §2.3 pushed the code, do **not** copy the whole repository again. Copy only what GitHub cannot carry, to `<TRANSFER_METHOD>` (encrypted USB or `<VAULT>`; do not use plain email or chat):

- [ ] The private `.env` file. It must be the exact same file; do not regenerate secrets.
- [ ] The matching `db-<STAMP>.dump` and `uploads-<STAMP>.tar.gz`, plus `backups\backup.log`.
- [ ] Any locally stored Strapi admin credential record and Cloudflare/Wrangler credential record held outside the repo.
- [ ] A note of the freeze commit SHA from §2.3 so §4.1 can prove the clone matches.

If §2.3 was not completed, stop. Do not fall back to copying an unversioned working tree unless `<CUTOVER_APPROVER>` explicitly approves it in §7; that loses the audit trail this runbook depends on.

Also upload the stamped pair and a copy of `.env` to `<VAULT>` immediately. `backup.ps1` prunes local files older than 14 days on later runs.

Record checksums on both sides:

```powershell
Get-FileHash backups\db-<STAMP>.dump -Algorithm SHA256
Get-FileHash backups\uploads-<STAMP>.tar.gz -Algorithm SHA256
Get-FileHash .env -Algorithm SHA256
```

The `.env` hash is for integrity only; do not paste the file or its values into the evidence log.

### 3.5 Leave the old PC in a safe state

- [ ] Keep container `yvos-postgres` running and containers `yvos-strapi` / `yvos-gateway` stopped.
- [ ] Do **not** power off or wipe the old PC yet.
- [ ] Do **not** remove `yvos_postgres_data` or `yvos_private_uploads`.
- [ ] Do **not** reset Tailscale Funnel/Serve on the old PC until §5.2; that avoids a gap before the new host is ready.

The old machine is now a data-frozen fallback at `<STAMP>`, not yet a powered-off standby.

## 4. New PC — restore and configure from fresh

Work as `<SERVICE_WINDOWS_USER>`. Use the same repository path if possible: `C:\source\repos\Customer-Portal` (referred to below as `<NEW_REPO_PATH>`).

### 4.1 Get the code and place private files

This is where the GitHub-first approach happens. Clone the code; copy secrets and backups separately.

1. Confirm Git and Docker are installed and the service user is logged in:

   ```powershell
   git --version
   node --version
   npm --version
   docker --version
   docker compose version
   ```

2. Clone the private repo to the same path. If the folder does not exist, create the parent and clone into it:

   ```powershell
   New-Item -ItemType Directory -Force -Path "C:\source\repos" | Out-Null
   cd C:\source\repos
   git clone <REPO_URL> Customer-Portal
   cd <NEW_REPO_PATH>
   git status --short --branch
   git log -1 --oneline
   ```

   If `<NEW_REPO_PATH>` already exists and contains a clone, use `git fetch origin` and `git checkout main` / `git pull --ff-only` instead. The cloned commit SHA must match the freeze commit recorded in §7.3.

3. Confirm the clone is code-only and the secrets are absent:

   ```powershell
   Test-Path -LiteralPath .env
   Get-ChildItem -LiteralPath backups -ErrorAction SilentlyContinue
   git check-ignore -v .env backups
   ```

   Expected: `.env` does not exist, `backups\` has no migrated dump/archive, and `.gitignore` still covers `.env` and `backups\`.

4. Place the private files from `<TRANSFER_METHOD>` or `<VAULT>`:

   ```powershell
   New-Item -ItemType Directory -Force -Path backups | Out-Null
   Copy-Item -LiteralPath <TRANSFER_METHOD>\.env -Destination .env
   Copy-Item -LiteralPath <TRANSFER_METHOD>\db-<STAMP>.dump -Destination backups\db-<STAMP>.dump
   Copy-Item -LiteralPath <TRANSFER_METHOD>\uploads-<STAMP>.tar.gz -Destination backups\uploads-<STAMP>.tar.gz
   ```

   Do not run `scripts\new-env.ps1`. Do not copy secrets into the Git history.

5. Verify the hashes match §3:

   ```powershell
   cd <NEW_REPO_PATH>
   Get-FileHash backups\db-<STAMP>.dump -Algorithm SHA256
   Get-FileHash backups\uploads-<STAMP>.tar.gz -Algorithm SHA256
   Get-FileHash .env -Algorithm SHA256
   ```

If a hash differs, stop. Do not start containers with a corrupted dump, archive or `.env`. If the clone is missing uncommitted files that were not pushed, that is a sign §2.3 was incomplete; go back to the old PC, commit/push, and reclone rather than manually patching files.

### 4.2 Edit only the intended `.env` values

Before editing, save the transferred file to `<VAULT>` as `env-transferred-<STAMP>.env` so a later diff can prove only intended changes were made. Then open `.env` and make only these intentional cutover changes:

- `TAILNET_HOST=<NEW_TAILNET_HOST>` — the dedicated Tailscale hostname from §2.
- `MANAGER_EMAILS=<MANAGER_EMAIL_LIST>` — service-owned logins, starting with `<SERVICE_EMAIL>`. Remove personal addresses.
- If §2 moved alerts to a store-owned mailbox, also change `SMTP_USER`, `SMTP_PASSWORD`, `ALERT_EMAIL_FROM` and `ALERT_EMAIL_TO`. Record this as an ownership change, not a host-move secret rotation.

Keep every other value exactly as transferred:

- `PORTAL_ORIGIN=https://yvos-feedback.pages.dev` — unchanged, so posters stay valid.
- `POSTGRES_PASSWORD`, `STRAPI_*` and `TURNSTILE_SECRET_KEY` — unchanged; these protect the restored data and tokens.
- `SMOKE_TEST_MODE=false` — must remain false on any externally reachable host.

After these edits, diff against the retained transferred copy and record a second `.env` hash as the **post-cutover baseline** in §7.3. The §3 hash proves the transfer was intact; the diff proves the changes were limited to §4.2. If you need to change a data-protecting secret later, treat it as a separate security change and record it in §7; never change it as part of a routine host move.

### 4.3 Authenticate the deployment tools

```powershell
cd <NEW_REPO_PATH>\customer
$env:CLOUDFLARE_API_TOKEN = '<STORE_OWNED_PAGES_TOKEN>'
npx wrangler whoami
cd <NEW_REPO_PATH>
```

A one-off `npx wrangler login` is acceptable, but a named store-owned token is preferred for handover. Confirm Tailscale before starting the stack:

```powershell
tailscale status
```

Expected: `<SERVICE_TAILSCALE_NAME>` is connected. Do **not** configure Funnel or Serve yet; that is §5.

### 4.4 Start the stack, then restore the data

```powershell
cd <NEW_REPO_PATH>
docker compose config -q
docker compose up -d --build
docker compose ps
```

Docker will create fresh empty `yvos_postgres_data` and `yvos_private_uploads` volumes. That is expected: the next command overwrites the empty database with the migrated one.

```powershell
.\scripts\restore.ps1 -Dump backups\db-<STAMP>.dump -Uploads backups\uploads-<STAMP>.tar.gz -ConfirmRestore
```

The restore script stops only `strapi` and `gateway`, restores Postgres, overlays the uploads archive, restarts those services and runs the smoke test. Never substitute `docker compose down -v`.

### 4.5 Verify the restored host locally

```powershell
curl.exe http://127.0.0.1:1337/_health
.\scripts\smoke-test.ps1
docker compose ps
```

Also in a browser **on the new PC**:

- [ ] `http://localhost:1337/admin` loads and the existing Strapi admin login works.
- [ ] Categories are present (expected: the signed-off 24, including `Other`).
- [ ] A known submission reference from the old host is visible with its image.
- [ ] A known manager account is present with the `Manager` role.

If Strapi admin login fails, use §7, not a fresh `new-env.ps1` run.

### 4.6 Install host operations and start new backup history

In an **elevated** PowerShell as `<SERVICE_WINDOWS_USER>`:

```powershell
cd <NEW_REPO_PATH>
.\scripts\install-startup-task.ps1
.\scripts\install-backup-task.ps1
.\scripts\install-host-alert-task.ps1
.\scripts\install-disk-monitor-task.ps1
```

Verify the exact task names, then confirm and seed backups:

```powershell
schtasks /query /tn "YourVoiceOurShelves-Start"
schtasks /query /tn "YourVoiceOurShelves-Backup"
schtasks /query /tn "YourVoiceOurShelves-HostAlert"
schtasks /query /tn "YourVoiceOurShelves-DiskMonitor"
docker compose config --images
rclone listremotes
rclone ls r2crypt:<R2_BUCKET>
.\scripts\backup.ps1
```

Record the new backup stamp and `docker compose config --images` output in §7. Keep the original `<STAMP>` pair in `<VAULT>` even after the new backup exists.

## 5. Cutover and verification

`<CUTOVER_APPROVER>` owns the go/no-go. Keep the old PC powered on; its listeners are removed in §5.2 and it stays out of service until every box in §5.5 is ticked.

### 5.1 Run the destructive drills first, while no public traffic is live

If `<CUTOVER_APPROVER>` approves, do T329 now — immediately after §4 restored the data and before any new Funnel is enabled. The old gateway was stopped in §3.2 and the new Funnel is not configured until §5.2, so no public submission can reach either host even though the old Funnel is still configured. Re-restoring the same `<STAMP>` pair is low risk.

```powershell
cd <NEW_REPO_PATH>
.\scripts\restore.ps1 -Drill
.\scripts\restore.ps1 -Dump backups\db-<STAMP>.dump -Uploads backups\uploads-<STAMP>.tar.gz -ConfirmRestore
```

`restore.ps1 -Drill` is a dry announcement only: it prints the drill plan and does not change data. The second command is the actual destructive restore. Record the dated result in `backups\restore-drill-<DRILL_STAMP>.md`, `PRODUCTION_CHECKLIST.md` T329 and `pilot\PILOT_RUNBOOK.md`. T329 cannot be waived.

If approval is not granted, stop here: the new host must not be declared live and the old stack stays stopped as in §3.2. If public service must resume immediately, `docker compose up -d` on the old PC, then re-freeze with `docker compose stop strapi gateway` and take a new post-freeze pair; record the new `<STAMP>` in §7. Keep all data volumes intact.

### 5.2 Move the Tailscale listeners

On the **old PC**, release the public/private listeners:

```powershell
tailscale funnel reset
tailscale serve reset
tailscale funnel status
tailscale serve status
```

Expected: Funnel and Serve are off/absent. If your Tailscale version rejects `reset`, disable Serve/Funnel in the GUI instead.

On the **new PC**, enable them:

```powershell
tailscale serve --bg --https 8443 http://127.0.0.1:8091
tailscale funnel --bg --https 443 http://127.0.0.1:8090
tailscale serve status
tailscale funnel status
```

Expected mappings:

- `8443 → http://127.0.0.1:8091` — admin, tailnet only.
- `443 → http://127.0.0.1:8090` — public API, Funnel.

### 5.3 Repoint Cloudflare and, only if needed, redeploy the portal

The Pages project and `PORTAL_ORIGIN` stay unchanged, so **do not regenerate or reprint QR codes**. Because the new host uses the dedicated `<NEW_TAILNET_HOST>`, update the Pages Function secret unconditionally:

```powershell
cd <NEW_REPO_PATH>\customer
$env:CLOUDFLARE_API_TOKEN = '<STORE_OWNED_PAGES_TOKEN>'
'https://<NEW_TAILNET_HOST>' | npx wrangler pages secret put API_UPSTREAM_ORIGIN --project-name yvos-feedback
```

If Git HEAD differs from the last Pages deployment recorded in §3.1/§7.3, rebuild and deploy:

```powershell
$env:VITE_API_ORIGIN = ''
$env:VITE_TURNSTILE_SITE_KEY = '<TURNSTILE_SITE_KEY>'
npm ci
npm run build
npx wrangler pages deploy dist --project-name yvos-feedback --branch main --commit-dirty true
```

Omit `--commit-dirty true` when the working tree is clean. Confirm `qr-codes\manifest.json` URLs still start with the unchanged Pages origin.

### 5.4 Update managers

- [ ] Replace old `:8443` bookmarks with `https://<NEW_TAILNET_HOST>:8443`.
- [ ] Managers connect Tailscale with their store-owned logins.
- [ ] Each login is in `MANAGER_EMAILS`; a `403` means Tailscale is disconnected, the email is missing, or `REQUIRE_TAILSCALE_IDENTITY` is not `true`.
- [ ] Strapi `/admin` is still only `http://localhost:1337/admin` on the new PC and is never tunnelled.

### 5.5 Go/no-go checklist

Run on the new host:

```powershell
cd <NEW_REPO_PATH>
.\scripts\smoke-test.ps1
.\scripts\gateway-matrix-test.ps1
.\scripts\check-logs.ps1 -All
.\scripts\host-alert.ps1 -TestAlert
```

Confirm:

- [ ] Public portal and `GET /api/public/categories` work from mobile data.
- [ ] CORS allows `https://yvos-feedback.pages.dev` and denies an unrelated origin.
- [ ] `x-powered-by` is absent on public and admin responses.
- [ ] Gateway matrix proves only `POST /api/public/submissions` and `GET /api/public/categories` are public.
- [ ] Anonymous `/api/manage/*` writes return `403`.
- [ ] Manager login reaches **Category settings** on the new URL.
- [ ] Scan the poster QR on a real phone, submit with a photo, find the reference in the dashboard, open detail, set status/priority and verify the CSV export row.
- [ ] Admin URL is unreachable from off-tailnet; Strapi `/admin` is not reachable through Funnel.
- [ ] Uptime monitor in §2 reports the public portal/API green.
- [ ] Log review shows no customer text, tokens or query strings.

Reboot drill (T328) on the new PC:

```powershell
docker compose ps
Restart-Computer
```

After Windows, Docker Desktop and scheduled tasks recover, run:

```powershell
docker compose ps
.\scripts\smoke-test.ps1
.\scripts\check-logs.ps1
```

Record start/end times and any manual intervention in `pilot\PILOT_RUNBOOK.md`.

`<CUTOVER_APPROVER>` signs the go/no-go in `PRODUCTION_CHECKLIST.md` and `pilot\PILOT_RUNBOOK.md`. Only then power off/disconnect the old PC. Do not wipe it yet — see §6.

## 6. Handover and old-PC decommission

The move is not complete until someone other than you can operate the system. `<SUCCESSOR>` is the primary owner and `<BACKUP_OWNER>` is the backup.

### 6.1 Hand over credentials and routine operations

Put this inventory in `<VAULT>`; share only by store-approved method:

| Credential / asset | Owner | Notes |
|---|---|---|
| Tailscale admin console | `<TAILSCALE_ADMIN>` | Service account, MFA on, Funnel enabled for `<SERVICE_TAILSCALE_NAME>`. |
| `<SERVICE_EMAIL>` login | `<SUCCESSOR>` | Never your personal `mo-lenovo` identity. |
| Cloudflare account + `yvos-feedback` Pages | `<CLOUDFLARE_OWNER>` | Store-owned token for `wrangler`; Turnstile widget included. |
| Git remote `<REPO_URL>` | `<REPO_OWNER>` | Store-owned private repo; includes `posters\`, `pilot\`, `migrations\`, `.assets\`. |
| Strapi admin at `http://localhost:1337/admin` | `<SUCCESSOR>` | Loopback-only on the new PC. |
| SMTP mailbox + `ALERT_EMAIL_*` | `<ALERT_OWNER>` | Store-owned mailbox. |
| `r2crypt` / `<R2_BUCKET>` | `<BACKUP_OWNER>` | Encrypted offsite backups. |
| Windows local admin `<SERVICE_WINDOWS_USER>` | `<WINDOWS_ADMIN>` | Runs scheduled tasks at logon. |
| `<UPTIME_MONITOR>` | `<MONITOR_OWNER>` | Alerts to a store-owned channel. |
| Migrated `<STAMP>` backup pair | `<BACKUP_OWNER>` | Retain in `<VAULT>` for `<RETENTION_PERIOD>`. |

Have `<SUCCESSOR>` complete this unaided:

- [ ] Manager onboarding from `pilot\PILOT_RUNBOOK.md`, including Tailscale connection and login at `https://<NEW_TAILNET_HOST>:8443`.
- [ ] Open one submission in under five minutes, set status/priority and export the CSV row.
- [ ] Run `.\scripts\smoke-test.ps1` and `.\scripts\backup.ps1`; find the new stamp in `backups\backup.log`.
- [ ] Run `.\scripts\check-logs.ps1 -All` and state that the review must show no customer text, tokens or query strings.
- [ ] State out loud why `docker compose down -v` and Docker Desktop Reset/Clean/Purge are forbidden.

Record the date and result in §7.

### 6.2 Update project documentation

On the new host, replace host-specific literals and record the new reality:

- [ ] `README.md` addresses table and deploy command: `<NEW_TAILNET_HOST>` in place of the old personal hostname.
- [ ] `.env.example`: generic `<NEW_TAILNET_HOST>`/`MANAGER_EMAILS` guidance, no personal email.
- [ ] `plan\DECISIONS.md` §3: new host identity and ownership.
- [ ] `plan\SECURITY_REVIEW.md`: new admin URL and identity-chain evidence.
- [ ] `PRODUCTION_CHECKLIST.md`: T328/T329/T330 evidence and open-item status.
- [ ] `pilot\PILOT_RUNBOOK.md`: new URL, drill records, go/no-go and successor name.
- [ ] `migrations\HOST_MIGRATION_RUNBOOK.md`: fill every placeholder in §7 and update the admin URL in §5.4 if it changed.

Commit and push these changes to `<REPO_URL>`. Do not commit `.env` or `backups\`.

### 6.3 Keep the old PC as cold standby

Until `<STANDBY_PERIOD>` ends and `<SUCCESSOR>` signs off:

- [ ] Old PC stays powered off and disconnected; it must not run the stack or Tailscale listeners.
- [ ] Its disk and Docker volumes remain intact.
- [ ] No one removes `yvos_postgres_data` or `yvos_private_uploads`.
- [ ] The `<STAMP>` pair remains in `<VAULT>` even after new backups accumulate.

Any final source-side backup must be taken in §3 before standby. Do not restart the old PC after §5.5 except for an approved §7.1 rollback.

### 6.4 Resignation-day decommission

Only on the agreed date, with `<SUCCESSOR>` present:

1. Confirm the new host has passed §5.5 and `backups\backup.log` shows at least one new-host backup with `Offsite copy verified`.
2. Remove the old node from the Tailscale admin console.
3. Revoke your personal access to Cloudflare, Git, SMTP and any remaining tailnet devices at `<REVOKE_TIMING>`.
4. Hand over the vault to `<SUCCESSOR>` and `<BACKUP_OWNER>`; rotate any credential that was shared with you personally.
5. Decommission the **whole old machine** as agreed — wipe, keep as spare hardware, or e-waste. Do not use Docker Desktop Reset/Clean/Purge while other projects still share that daemon; if the machine itself is being retired, confirm no other project needs it first.
6. Record the decommission date, who was present and the final `<STAMP>` in §7.

## 7. Recovery branches and evidence log

### 7.1 Recovery branches

Stop and fix before proceeding; never improvise around these branches.

| Symptom | Action |
|---|---|
| Hash mismatch on dump or uploads archive | Stop. Recopy from `<TRANSFER_METHOD>`/`<VAULT>`, rerun the hash, and only then start containers. Never start with a dump/archive whose hash does not match §3. For `.env`, compare against the §3 transfer hash before editing, then diff against `env-transferred-<STAMP>.env` after editing. |
| New-PC clone is missing a file, or its commit SHA differs from §2.3 | Stop. On the old PC, confirm `git status` is clean, commit/push the missing work, then reclone or `git fetch`/`git pull --ff-only` on the new PC. Do not hand-copy unversioned files into the clone; that hides drift. |
| Private repo clone/auth fails | Use the store-owned GitHub account/token or deploy key recorded in `<VAULT>`. Do not create a personal GitHub account, and do not replace the repo with a zip of the old working tree unless `<CUTOVER_APPROVER>` approves the fallback in §7. |
| `git push` is rejected because the private repo already has commits | Do **not** force-push. Inspect `git log --oneline --all`; if the remote is only an accidental README/init commit, delete and recreate the empty private repo, or deliberately merge the unrelated histories and record the decision in §7. |
| `.env` missing or unreadable | Recover `env-transferred-<STAMP>.env` from `<VAULT>`, copy it to `<NEW_REPO_PATH>\.env`, reapply only the §4.2 edits, diff, then record a new post-cutover hash. Do **not** run `scripts\new-env.ps1` — this is the same environment, so new secrets would orphan the restored data. |
| Strapi admin login fails | First confirm `curl.exe http://127.0.0.1:1337/_health`; if it fails, run `docker compose up -d strapi gateway` and recheck before resetting anything. Then diff `.env` against `env-transferred-<STAMP>.env`; if `ADMIN_JWT_SECRET`, `APP_KEYS` or `JWT_SECRET` differ, restore those exact values from the retained copy rather than resetting a password. List/reset an admin inside the running container: `docker compose exec strapi npx strapi admin:list-users`, then `docker compose exec strapi npx strapi admin:reset-user-password --email="<ADMIN_EMAIL>"` and enter `<NEW_PASSWORD>` at the prompt. If no admin exists, run `docker compose exec strapi npx strapi admin:create-user` and follow the prompts. Record only that a reset happened — never the password. Resume at §4.5. |
| Funnel/Serve conflict or stale listeners | On the old PC run `tailscale funnel reset` and `tailscale serve reset`. On the new PC rerun the two `--bg` commands from §5.2. Confirm the Tailscale admin console still allows Funnel for `<SERVICE_TAILSCALE_NAME>`. |
| Pages returns `502` / upstream fails | The Pages Function secret is stale. Re-run the `API_UPSTREAM_ORIGIN` command in §5.3 with `<NEW_TAILNET_HOST>`, then redeploy the Pages build. |
| Manager gets `403` at `:8443` | Confirm Tailscale is connected, the login is in `MANAGER_EMAILS`, and `REQUIRE_TAILSCALE_IDENTITY=true`. Check gateway logs with `.\scripts\check-logs.ps1 -All`. |
| Missing shopper images after restore | Confirm the dump and archive share the same `<STAMP>`. Inspect the **specific** archive with `docker run --rm -v "$(Get-Location)\backups\uploads-<STAMP>.tar.gz:/archive.tar.gz:ro" alpine:3.22 tar tzf /archive.tar.gz`. `-ListUploads` selects the newest archive and is not sufficient after new backups exist. Rerun the §4.4 restore with the matched pair. Do not mix stamps. |
| Both hosts accidentally running | Stop the old stack immediately (`docker compose stop strapi gateway`) and remove its Tailscale listeners. Only one host may own `443`/`8443`. |
| Rollback with approval | `<CUTOVER_APPROVER>` and `<TAILSCALE_ADMIN>` must authorize it. Stop the new stack with `docker compose stop strapi gateway`, reset the new host's listeners, re-enable the old host's Funnel/Serve using `<OLD_TAILNET_HOST>`, restart the old stack (`docker compose up -d`, never with `-v`), and restore the old `<STAMP>` pair if data was written on the new host. Revert `API_UPSTREAM_ORIGIN` to `<OLD_API_UPSTREAM_ORIGIN>`, restore manager bookmarks to `<OLD_MANAGER_URL>`, and undo any Pages deploy from §5.3. Preserve the new host's volumes until approved writes are exported. Before resignation day only: using the retired personal node is a temporary exception that must be recorded. Never re-enable it on or after resignation day. |
| Scheduled tasks absent | Rerun the four elevated installers from §4.6 and verify the exact names `YourVoiceOurShelves-Start`, `-Backup`, `-HostAlert` and `-DiskMonitor` with `schtasks /query /tn`. |
| Offsite backup missing | Configure `r2crypt` over `<R2_BUCKET>` on the new PC, then rerun `.\scripts\backup.ps1` and confirm `Offsite copy verified` in `backup.log`. |
| Docker daemon conflict with another stack | Only start/stop the Compose services `postgres`, `strapi` and `gateway` (containers `yvos-postgres`, `yvos-strapi`, `yvos-gateway`). Never remove unrelated containers or volumes, and never use Docker Desktop Reset/Clean/Purge while another project needs the daemon. |

### 7.2 Placeholder inventory

Record values as they are produced; several are required before §3. Store secret **values** only in `<VAULT>`, never in this table.

| Placeholder | Value / pointer |
|---|---|
| `<CUTOVER_WINDOW>` | |
| `<CUTOVER_APPROVER>` | |
| `<TRANSFER_METHOD>` | |
| `<NEW_REPO_PATH>` | |
| `<STAMP>` | Backup pair stamp from §3 |
| `<DRILL_STAMP>` | Generated by `restore.ps1 -Drill` |
| `<SERVICE_TAILSCALE_NAME>` | |
| `<SERVICE_EMAIL>` | |
| `<NEW_TAILNET_HOST>` | |
| `<OLD_TAILNET_HOST>` | Rollback only; `mo-lenovo.tailc2c0a0.ts.net` |
| `<OLD_API_UPSTREAM_ORIGIN>` | Rollback only; old upstream value |
| `<OLD_MANAGER_URL>` | Rollback only; old `:8443` URL |
| `<MANAGER_EMAIL_LIST>` | |
| `<SERVICE_WINDOWS_USER>` | |
| `<WINDOWS_ADMIN>` | |
| `<TAILSCALE_ADMIN>` | |
| `<CLOUDFLARE_OWNER>` | |
| `<STORE_OWNED_PAGES_TOKEN>` | Vault pointer only |
| `<TURNSTILE_SITE_KEY>` | Public build-time value |
| `<ADMIN_EMAIL>` | Strapi admin email for recovery only |
| `<NEW_PASSWORD>` | Vault pointer only; never write the value in this log |
| `<REPO_URL>` | |
| `<REPO_OWNER>` | |
| `<R2_BUCKET>` | |
| `<ALERT_OWNER>` | |
| `<UPTIME_MONITOR>` | |
| `<MONITOR_OWNER>` | |
| `<VAULT>` | |
| `<VAULT_OWNER>` | |
| `<SUCCESSOR>` | |
| `<BACKUP_OWNER>` | |
| `<STANDBY_PERIOD>` | |
| `<RETENTION_PERIOD>` | |
| `<REVOKE_TIMING>` | |

Any password used in §7.1, including `<NEW_PASSWORD>`, is stored only in `<VAULT>` and is never written into this log.

### 7.3 Migration record

| Item | Old PC | New PC | Evidence |
|---|---|---|---|
| Git HEAD at freeze | | | §3.1 output |
| Pages deployment at freeze | | | §3.1 `wrangler pages deployments list` |
| `db-<STAMP>.dump` SHA-256 | | | §3.4 / §4.1 |
| `uploads-<STAMP>.tar.gz` SHA-256 | | | §3.4 / §4.1 |
| `.env` SHA-256 at transfer | | | §3.4 / §4.1 |
| `.env` SHA-256 after §4.2 edits | — | | §4.2 post-cutover baseline |
| Tailscale hostname | `mo-lenovo.tailc2c0a0.ts.net` (personal, retired) | `<NEW_TAILNET_HOST>` | `tailscale status` |
| Pages origin | `https://yvos-feedback.pages.dev` | unchanged | `qr-codes\manifest.json` |
| Pages Function secret | old upstream | `<NEW_TAILNET_HOST>` | deploy log |
| `docker compose config --images` | | | §3.1 / §4.6 |
| First new-host backup stamp | — | | `backups\backup.log` |

### 7.4 Verification and sign-off

| Check | Date | Result | Evidence / signer |
|---|---|---|---|
| T329 restore drill on new PC | | | `backups\restore-drill-<DRILL_STAMP>.md` / `<CUTOVER_APPROVER>` |
| Smoke test | | | `.\scripts\smoke-test.ps1` output |
| Gateway matrix | | | `.\scripts\gateway-matrix-test.ps1` output |
| Log review | | | `.\scripts\check-logs.ps1 -All` output |
| Real-phone poster scan + submission | | | reference number |
| Category settings login | | | manager name |
| T328 reboot drill | | | `pilot\PILOT_RUNBOOK.md` |
| T330 go/no-go | | | `PRODUCTION_CHECKLIST.md` / `<CUTOVER_APPROVER>` |
| Successor unaided walkthrough | | | `<SUCCESSOR>` |
| Old PC decommission | | | date, witnesses, final `<STAMP>` |
