# Blocker Resolution Runbook

Work from the repo root unless a step says otherwise.

Current status:

- `T251` is resolved: Docker DNS now resolves, gateway image builds, and the SPA is present at `/usr/share/nginx/html/index.html`.
- `T252` is resolved: Tailscale is connected, Serve/Funnel are configured, admin URL serves the SPA, Manager user is seeded, and interactive login/list/detail/status-change smoke passed.
- Temporary Manager password rotation is deferred by the user; no password is stored in this runbook.
- `T253` remains open and blocked until an explicit commit request is given.
- `T218`, `T219`, `T222`, and `T223` remain pending external/deploy/phone tasks.

Never run `docker compose down -v`, and never use Docker Desktop **Reset / Clean / Purge data**. Other projects share this Docker daemon.

---

## 1. Unblock Docker DNS (`T251`) — resolved

Evidence after the DNS edit: container lookup exits `0`, `npm ping` succeeds, `docker compose build gateway` succeeds, and the built image contains the SPA.

- [ ] Confirm the failure:

  ```powershell
  docker run --rm node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a getent hosts registry.npmjs.org; "exit=$LASTEXITCODE"
  ```

- [ ] In Docker Desktop, open **Settings → Docker Engine** and add/replace DNS:

  ```json
  "dns": ["1.1.1.1", "8.8.8.8"]
  ```

- [ ] Click **Apply & Restart**.

  This affects other projects sharing the daemon. Restore the previous setting afterwards if your shared-daemon policy requires it.

- [ ] Re-run the lookup from step 1. Expected: an IP address and `exit=0`.

- [ ] Validate and build the gateway:

  ```powershell
  docker compose config -q
  docker build --check -f gateway/Dockerfile --target admin-build .
  docker compose build gateway
  ```

- [ ] Replace only the gateway container:

  ```powershell
  docker compose up -d --no-deps gateway
  docker compose ps gateway
  ```

- [ ] Mark `T251` done only after the gateway image build succeeds.

---

## 2. Unblock Tailscale (`T252`) — resolved

Evidence: `tailscale status` shows `mo-lenovo` and `iphone-13-pro-max`; `serve status` maps `:8443 → http://127.0.0.1:8091`; `funnel status` maps `:443 → http://127.0.0.1:8090`.

- [ ] Open the Tailscale GUI, sign in with the manager account, and confirm **Connected**.

- [ ] Verify:

  ```powershell
  tailscale status
  ```

  Expected: this PC listed as `mo-lenovo` with a `100.x` address.

- [ ] Check existing Serve/Funnel config:

  ```powershell
  tailscale serve status
  tailscale funnel status
  ```

- [ ] Confirm these mappings exist:

  - `8443 → 127.0.0.1:8091` admin
  - `443 → 127.0.0.1:8090` public API

- [ ] If mappings are missing, add them with the CLI syntax confirmed on this machine:

  ```powershell
  tailscale serve --bg --https 8443 http://127.0.0.1:8091
  tailscale funnel --bg --https 443 http://127.0.0.1:8090
  ```

  Expected: `serve status` shows `:8443 → http://127.0.0.1:8091`; `funnel status` shows `:443 → http://127.0.0.1:8090`.

- [ ] Re-check both status commands.

- [ ] If status still says `NoState`, restart the Tailscale service from the GUI and repeat the verification.

---

## 3. Smoke test (`T252`) — resolved

Evidence: browser smoke passed on 2026-11-23 — login → Submissions → detail drawer → Change status succeeded on `YVOS-2026-000191` (`New → Under review`), status history shows the manager attribution, gateway matrix passed 17/17, and `/api/manage/submissions` returned `200`. The temporary Manager password must be rotated.

- [ ] Ensure the running container uses the rebuilt image.
 Building the image alone leaves the old container in place and returns `Admin console placeholder`.

  ```powershell
  docker compose up -d --no-deps gateway
  docker compose ps gateway
  $body = curl.exe -sS https://mo-lenovo.tailc2c0a0.ts.net:8443/
  if ($body -match 'Admin console placeholder') { throw 'stale gateway container' }
  ```

- [ ] Confirm the Manager user exists and can reach `/api/manage/submissions` (temporary password supplied in session; rotate after smoke test).

- [ ] In a browser on the tailnet, open `https://<tailnet-host>:8443`.

- [ ] Sign in with the Strapi manager account.

  Known traps already fixed in this tree:

  - Valid login returned `500` with `Cannot send secure cookie over unencrypted connection`; `backend/config/plugins.ts` now sets `sessions.cookie.secure: false` for the internal HTTP hop.
  - Strapi boot failed on `gin_trgm_ops does not exist for access method "btree"`; `20261122000100_demand_group_normalized_name_trgm.js` now uses `USING gin`.
  - Strapi boot failed on missing `/opt/scripts/validate-contracts.mjs`; `docker-compose.yml` restores read-only `./contracts:/opt/contracts` and `./scripts:/opt/scripts` mounts.

- [ ] Verify:

  - Submissions list opens.
  - Detail drawer opens.
  - Status change succeeds.

- [ ] Run the gateway matrix (it needs `TAILNET_HOST` and one manager email from `.env`):

  ```powershell
  $values = @{}; Get-Content -LiteralPath ".env" | ForEach-Object { if ($_ -match '^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$') { $values[$Matches[1]] = $Matches[2] } }
  .\scripts\gateway-matrix-test.ps1 -HostName $values['TAILNET_HOST'] -Identity (($values['MANAGER_EMAILS'] -split ',')[0].Trim())
  ```

  `scripts/smoke-test.ps1` is referenced by the README but does not exist in this tree; do not rely on it.

- [ ] Check tailnet URLs:

  ```powershell
  curl.exe -sS -o NUL -w 'public_categories=%{http_code}\n' https://mo-lenovo.tailc2c0a0.ts.net/api/public/categories
  curl.exe -sS -o NUL -w 'admin_index=%{http_code}\n' https://mo-lenovo.tailc2c0a0.ts.net:8443/
  ```

  Expected: `200` for both. `/healthz` is intentionally localhost-only; it returns `404` through the tailnet host.

- [x] Mark `T252` done only after interactive login, list, detail, and status change all pass.

---

## 4. Commit (`T253`, then `T223`)

- [ ] Review:

  ```powershell
  git status
  git diff --check
  git diff --stat
  git diff --cached --stat
  ```

- [ ] Stage intended files:

  ```powershell
  git add -A
  ```

- [ ] Confirm no `.env`, secrets, or unrelated project files are included.

- [ ] Commit:

  ```powershell
  git commit -m "feat: add manager operations dashboard and demand matching"
  ```

No commit has been made yet.

---

## 5. Remaining external tasks

- [ ] `T218`: deploy portal with Cloudflare login.

  ```powershell
  cd customer
  npm ci
  npm run build
  npx wrangler pages deploy dist --project-name yvos-feedback
  ```

  Set Pages vars `VITE_API_ORIGIN` and `VITE_TURNSTILE_SITE_KEY`, then verify `https://yvos-feedback.pages.dev`.

- [ ] `T219`: install Tailscale on a real phone and test the admin over mobile data.

- [ ] `T222`: fix the phone findings from `T219`.

- [ ] `T223`: commit and note the deploy command in the README.

---

A few things worth a second look:
- Is changing Docker daemon DNS acceptable given other projects share this daemon?
- Should T251 count as done after image build, or only after tailnet smoke passes?
- Should the commit include all staged admin and unstaged backend work, or be split by task?
