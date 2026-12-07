# AI agent handoff — rebuild YVOS on the new PC to full parity

You are the migration operator. Your job is to restore this application on the new
Windows PC so it behaves as though the host never changed: same data, same public URL,
same QR codes, same manager workflow, same backup cadence. A running container is not
success. **Parity** is success.

Hand this file to the agent on the new PC together with the private bundle
`YVOS-Migration-Private-*` and access to the private repo
`https://github.com/mogborlahan/Customer-Portal`.

## Read first

1. Read this whole file.
2. Clone or locate the repo, then read `migrations/HOST_MIGRATION_RUNBOOK.md`.
3. Treat that runbook as the detailed source of truth for commands, ports, URLs,
   recovery branches and evidence. This file is the mission and the order of work.

If this file and the runbook disagree, stop and ask the human. Do not guess.

## Inputs

- Private bundle: `<PRIVATE_BUNDLE>` (usually
  `C:\Users\<user>\Desktop\YVOS-Migration-Private-*`).
- Repo: `https://github.com/mogborlahan/Customer-Portal`.
- Repo path: `C:\source\repos\Customer-Portal`.
- Old hostname (rollback only): `mo-lenovo.tailc2c0a0.ts.net`.
- Public origin that must not change: `https://yvos-feedback.pages.dev`.
- Cloudflare Pages project that must not change: `yvos-feedback`.

The bundle contains the exact `.env`, a latest matched backup pair, a fallback pair with
images, Wrangler records, and fill-in credential templates. Never commit the bundle,
`.env`, `backups\`, Wrangler records or filled credential files.

## Non-negotiables

- Do **not** run `scripts\new-env.ps1`. This is a move, not a fresh deployment.
- Do **not** run `docker compose down -v`, Docker Desktop Reset/Clean/Purge, or delete
  `yvos_postgres_data` / `yvos_private_uploads`.
- Do **not** mix a database dump from one `<STAMP>` with an uploads archive from another.
- Do **not** change `PORTAL_ORIGIN`; printed QR codes and `qr-codes\manifest.json` depend
  on it.
- Do **not** tunnel Strapi `/admin`. It stays loopback-only at
  `http://localhost:1337/admin`.
- Only one host may own Tailscale Funnel `443` and Serve `8443` at a time.
- Use store-owned Tailscale, Cloudflare, SMTP and Windows identities. Do not leave the
  system dependent on the personal `mo-lenovo` identity or personal Cloudflare account.
- Never print or commit secret values. If the human must supply a secret, have them edit
  the local template or vault entry; do not ask them to paste it into chat.
- Stop on a hash mismatch. Do not start containers with a corrupted `.env`, dump or
  uploads archive.
- Do not wipe or permanently retire the old PC until parity is proven and the human
  signs off.

## When to stop for the human

Stop and ask only for a real gate:

1. A required credential is missing and cannot be filled locally.
2. A backup archive is unexpectedly empty and the human must decide whether images are
   expected.
3. A destructive restore would overwrite existing data on the new PC.
4. Cloudflare Pages would change project or origin.
5. The old PC would be wiped, disconnected permanently, or its Tailscale node removed.
6. A step would rotate `POSTGRES_PASSWORD`, `STRAPI_*` secrets or
   `TURNSTILE_SECRET_KEY`. Host move and credential rotation are separate decisions.

## Success criteria — parity

Do not declare success until all of these are true and recorded in
`migrations/HOST_MIGRATION_RUNBOOK.md` §7.3/§7.4:

- `docker compose ps` shows `yvos-postgres`, `yvos-strapi` and `yvos-gateway` healthy.
- `docker compose config -q` passes.
- Strapi health passes at `http://127.0.0.1:1337/_health`.
- Manager login works at `https://<NEW_TAILNET_HOST>:8443`.
- Public submission works through `https://yvos-feedback.pages.dev`.
- A shopper image uploads, is served back, and survives a restore check.
- Existing submissions, references, categories and images from the chosen backup pair
  are present.
- A printed poster QR still opens the same public origin and completes a submission.
- `.\scripts\smoke-test.ps1`, `.\scripts\gateway-matrix-test.ps1` and
  `.\scripts\check-logs.ps1 -All` pass.
- `.\scripts\backup.ps1` creates a new matched pair and `backup.log` says
  `Offsite copy verified`, not `SKIP offsite`.
- The four scheduled tasks exist: `YourVoiceOurShelves-Start`, `-Backup`, `-HostAlert`,
  `-DiskMonitor`.
- A reboot drill still brings the app back (T328).
- The old PC is retained as cold standby and is not serving traffic.
- Updated docs are committed and pushed without secrets.

## Work order

### 1. Inventory the new PC and the bundle

Confirm Windows, Docker Desktop, Node 22, Git, Tailscale, rclone and Wrangler are present.
Inspect the bundle: `.env`, `backups\`, `credentials\`, `MANIFEST-SHA256.txt`. Verify the
manifest hashes before using any file.

**Done when:** every bundle hash matches, required tools report versions, and you know
which backup pair you will restore.

### 2. Clone the repo

Clone the private repo to `C:\source\repos\Customer-Portal`. If it already exists, use
`git fetch origin` and `git pull --ff-only`; never force-push. Confirm the clone commit
matches the freeze commit in the runbook.

**Done when:** `git status --short --branch` is clean and `origin/main` matches local.

### 3. Place `.env` and choose the restore pair

Copy the bundle's exact `.env` to the repo root. Compare its SHA-256 with the bundle
manifest. Choose one matched pair:

- Latest: `db-20261127-020003.dump` + `uploads-20261127-020003.tar.gz`.
- Fallback with images: `20261126-213032` pair in `backups\fallback-with-images-20261126-213032\`.

The latest uploads archive is empty. If images are expected, use the fallback pair or
take a fresh backup on the old PC. Never mix stamps.

**Done when:** `.env` hash matches, the chosen pair shares one stamp, and both files are
in the new PC's `backups\` folder.

### 4. Apply only ownership changes

Edit `.env` only for genuine ownership changes:

- `TAILNET_HOST=<NEW_TAILNET_HOST>`
- `MANAGER_EMAILS=<MANAGER_EMAIL_LIST>`
- SMTP/alerts only if moving to a store-owned mailbox.

Keep `PORTAL_ORIGIN`, `POSTGRES_PASSWORD`, `STRAPI_*`, `TURNSTILE_SECRET_KEY` and
`SMOKE_TEST_MODE=false` unless the human explicitly approved a separate rotation.

Fill missing credentials from the bundle templates locally. Use new store-owned values
where the human supplied them; do not invent values.

**Done when:** the `.env` diff shows only intended changes and the post-edit hash is
recorded.

### 5. Restore data

Follow runbook §4.4. Run the restore drill first, then the approved restore. Verify the
database and images after restore. Confirm the expected submission counts and that a
known shopper image is present.

**Done when:** the app data and images match the chosen backup pair and the drill result
is recorded.

### 6. Start and verify locally

Run `docker compose config -q`, then bring up the stack without `-v`. Check logs,
Strapi health, gateway routing and the public API path. Do not expose Strapi admin.

**Done when:** all three containers are healthy and local health/routing checks pass.

### 7. Move Tailscale ownership

Sign in with the store-owned Tailscale identity. Set the new node name and hostname.
Configure Funnel `443` and Serve `8443` exactly as the runbook says. Remove the old
host's listeners only after the new host is reachable.

**Done when:** `https://<NEW_TAILNET_HOST>:8443` loads the manager surface and only the
new host owns `443`/`8443`.

### 8. Repoint Cloudflare Pages

Keep project `yvos-feedback` and origin `https://yvos-feedback.pages.dev`. Update the
Pages Function secret `API_UPSTREAM_ORIGIN` to `https://<NEW_TAILNET_HOST>` and redeploy.
Use the store-owned Cloudflare token from the vault, not a personal login.

**Done when:** the public origin reaches the new host and a public submission succeeds.

### 9. Install operations and backups

Install the four scheduled tasks under the dedicated Windows service account. Configure
encrypted `r2crypt` over `yvos-backups`. Run a fresh backup and confirm the offsite copy.

**Done when:** tasks exist, a new matched backup pair is written, and `backup.log` shows
`Offsite copy verified`.

### 10. Prove parity

Run every success criterion above. Record evidence and the sign-off in the runbook. Scan
a real printed poster, submit, confirm the reference in admin, and verify the image.
Reboot and repeat the essential checks.

**Done when:** every parity criterion has a dated result and the human signs the go/no-go.

### 11. Handover and cleanup

Update `README.md`, `plan\DECISIONS.md`, `plan\SECURITY_REVIEW.md`,
`PRODUCTION_CHECKLIST.md`, `pilot\PILOT_RUNBOOK.md` and the migration runbook with the new
host and evidence. Commit and push documentation only. Keep the old PC as cold standby.
Delete the plaintext bundle only after the transfer and restore are verified; otherwise
move it to the vault.

**Done when:** docs are pushed without secrets, the old PC is standby, and the plaintext
bundle is removed from the Desktop.

## Final report

Return a short report with:

- Chosen backup stamp and whether it included images.
- New Tailscale hostname and manager URL.
- Verification results for each parity criterion.
- Any credential that still needs the human to fill from the vault.
- Anything not checked, stated plainly.
- Confirmation that no secret was committed.
