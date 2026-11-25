# Blocker Resolution Runbook

Work from the repo root unless a step says otherwise.

Current status:

- `T251` is resolved: Docker DNS now resolves, gateway image builds, and the SPA is present at `/usr/share/nginx/html/index.html`.
- `T252` is resolved: Tailscale is connected, Serve/Funnel are configured, admin URL serves the SPA, Manager user is seeded, and interactive login/list/detail/status-change smoke passed.
- The Manager password was replaced in the database and verified through `/api/auth/local` and `/api/manage/submissions`; no password is stored in this runbook.
- `T253` is resolved: `938975a` was committed locally; no remote is configured, so nothing was pushed.
- `T218` and `T223` are resolved: Pages deployment `3cdf6c75…` is live on `main`, and the deploy command is in the README.
- `T222` is resolved: Turnstile token polling, downscaled JPEG photo fallback, single-use token reset after API errors, and a same-origin Pages Function API proxy were deployed; `T219` still needs the user to re-test on the phone.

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

Evidence: browser smoke passed on 2026-11-23 — login → Submissions → detail drawer → Change status succeeded on `YVOS-2026-000191` (`New → Under review`), status history shows the manager attribution, gateway matrix passed 17/17, and `/api/manage/submissions` returned `200`. The replacement Manager password was verified through the same endpoints.

- [ ] Ensure the running container uses the rebuilt image.
 Building the image alone leaves the old container in place and returns `Admin console placeholder`.

  ```powershell
  docker compose up -d --no-deps gateway
  docker compose ps gateway
  $body = curl.exe -sS https://mo-lenovo.tailc2c0a0.ts.net:8443/
  if ($body -match 'Admin console placeholder') { throw 'stale gateway container' }
  ```

- [x] Confirm the Manager user exists and can reach `/api/manage/submissions` with the replacement password (not stored here).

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

Committed locally as `938975a`; no remote is configured, so nothing was pushed.

---

## 5. Remaining external tasks

- [x] `T218`: deploy portal with Cloudflare login.

  ```powershell
  cd customer
  'https://mo-lenovo.tailc2c0a0.ts.net' | npx wrangler pages secret put API_UPSTREAM_ORIGIN --project-name yvos-feedback
  $env:VITE_API_ORIGIN = ''
  $env:VITE_TURNSTILE_SITE_KEY = '0x4AAAAAAGC9qmN6Y1gFIyZs'
  npm ci
  npm run build
  npx wrangler pages deploy dist --project-name yvos-feedback --branch main
  ```

  First deployed as `3cdf6c75-79d6-42fa-af65-c2494b88cfb7`, then the network-retry fix as
  `0b02c510.yvos-feedback.pages.dev`, then the full-spec portal as
  `de881c1a.yvos-feedback.pages.dev` on `main`. The `VITE_` values are build-time.
  `VITE_API_ORIGIN` must stay empty in production so the browser calls the same-origin
  Pages Function proxy at `/api/*`.

- [ ] `T219`: re-test the updated Pages deployment on a real phone over mobile data.

- [x] `T222`: fix the phone findings from `T219`.

- [x] `T223`: commit and note the deploy command in the README.

---

## 6. Phone findings (`T222`) — resolved

Evidence: the eight screenshots in `images/` were OCR'd, then the user reported further submit errors. Five issues blocked submissions on mobile:

- Cloudflare Turnstile showed `Success!` but the form still said `Waiting for the security check to finish.`
- Photo selection showed `This browser cannot save photos in the required format.`
- Submitting showed `We could not reach us right now. Your answers are saved on this device.`
- Submitting with a phone photo showed `Image dimensions exceed the limit`.
- Retrying after that error showed `Turnstile verification failed`.

The `503` error was browser Private Network Access: Chrome blocked the cross-origin fetch from `pages.dev` to `mo-lenovo.tailc2c0a0.ts.net` with `Permission was denied for this request to access the 'local' address space.` The dimension error came from falling back to the original oversized photo. The retry error came from reusing a single-use Turnstile token after a failed API response.

Fixes deployed in `3cdf6c75-79d6-42fa-af65-c2494b88cfb7`:

- `customer/src/components/Turnstile.tsx` now also polls `turnstile.getResponse()` in case the success callback is missed.
- `customer/src/lib/images.ts` now downscales and re-encodes to JPEG when the browser cannot encode WebP. The backend still re-encodes to WebP.
- `customer/src/routes/SubmissionPage.tsx` now clears and re-renders the Turnstile challenge after any backend error, not just `403`.
- `customer/functions/api/[[path]].ts` proxies `/api/*` from the Pages origin to the Tailscale Funnel upstream using the `API_UPSTREAM_ORIGIN` Pages secret. Production builds leave `VITE_API_ORIGIN` empty so browsers call same-origin `/api/*`.

Verification:

- Mobile-viewport Playwright test with a mocked Turnstile API and forced non-WebP `canvas.toBlob` result passed: `turnstile_polling_ok=True`, `image_fallback_ok=True`, `unsupported_format_error_absent=True`, `page_errors=0`.
- Remote Playwright test against the deployed Pages URL with a mocked Turnstile token confirmed the submit reaches the proxy and returns the expected backend `403` for the invalid test token; the `503` network symptom is absent.
- Large-image test with forced non-WebP encoding produced `image/jpeg`, `1600×1067`, and `dimension_fixed=True`.
- Retry test showed `initial_render_count=1`, `final_render_count=2`, and `token_reset_after_413=True`.

---

## 7. Full-spec forms — deployed

The four-form contract in `contracts/submission-rules.json` is now live. It adds the
user-supplied 23 categories, capitalized where needed, free-text store location, conditional
questions, 100/1000 character limits, and optional photo upload with a 3-file cap. All four
forms use the submit label `Send feedback` and the success message `Thanks! Your feedback
helps us make OjajaMore better.`

Changes include:

- `customer/src/routes/SubmissionPage.tsx` renders every form from the contract and saves drafts under `yvos.draft.v2.`.
- `backend/src/services/validation.ts` validates `fieldValues`, conditions, option lists, dates, ratings, and optional rating groups.
- `backend/database/migrations/20261124001000_upsert_product_categories.js` activates the 23 supplied categories.
- `backend/database/migrations/20261124001100_add_submission_form_fields.js` adds `formType`, `submittedAt`, `storeLocation`, and `fieldValues` to submissions.
- `admin/src/components/SubmissionDrawer.tsx` shows the new metadata and all structured answers.

Verification:

- `node scripts/validate-contracts.mjs`: `contracts OK (version 1.1.0)`.
- Backend: `npm run build && npm test` — 25 pass, 0 fail, 3 skipped.
- Customer and admin `npm run build`: passed.
- Strapi migrations applied; `product_categories` has 23 active rows and the four new submission columns exist.
- Remote Playwright with a mocked Turnstile widget submitted all four form types and reached `/confirmation` with no page errors; captured payloads contained `formType`, `submittedAt`, `storeLocation`, and expected `fieldValues`.

---

## 8. OjajaMore refinements — deployed

- Live `VALIDATION_ERROR` 400s were caused by `buildSubmissionPayload` sending
  `feedbackCategory` for `missing_product` and `product_suggestion`, where the contract
  rejects that field. The client now reads the rejection matrix before adding it.
- The shared contact/follow-up section is gone; the only shared question is store location,
  and stale draft values are filtered through the current contract before submission.
- Option radio/checkbox text now sits close to its control via `.choice-list .choice`.
- Public copy and theme now use `OjajaMore`, white, and `#4B0082`, with `ojaja-logo.png`
  served from `customer/public`.
- Deployed as `111da786.yvos-feedback.pages.dev` with asset `index-CcMKRL9-.js`.

Verification:

- `node scripts/validate-contracts.mjs`: `contracts OK (version 1.1.0)`.
- Backend: `npm run build && npm test` — 25 pass, 0 fail, 3 skipped.
- Customer and admin `npm run build`: passed.
- Replayed captured payloads through `validateFields`: 4 pass, 0 fail.
- Remote Playwright: four forms reached `/confirmation`, brand/logo asserted, no contact
  fields in payloads, no forbidden `feedbackCategory`, no page errors.
- `impeccable detect --json` on changed UI targets: `[]`.

---

## 9. Manager polish and category coverage — deployed

- The radio-option padding regression came from `.field label, .field legend { padding: 0px; }`
  overriding `.choice`. The fix uses the more specific `.choice-list .choice` selector;
  browser verification changed `paddingLeft` from `0px` to `12px`.
- A new idempotent migration adds the active `Other` category with slug `other` and
  document ID `00000000-0000-4000-8000-000000001024`. The customer fallback list was
  updated too, so offline startup still offers it.
- The manager now uses the OjajaMore logo, white background, and `#4B0082` tokens.
  The gateway build copies `contracts/` so the manager can import the shared contract.
- `SubmissionDrawer` now resolves answer labels and option values from
  `contracts/submission-rules.json`, and resolves category UUIDs through the manager
  category list. No raw keys or UUIDs are shown in the answer list.

Verification:

- `python verify_radio_padding.py`: `paddingLeft: 12px`, `offsetLeft: 18`,
  `inputLeft: 386`; no assertion failure.
- `python verify_other_category.py`: `{"count": 24, "hasOther": true}`.
- `python verify_admin_brand.py`: title `OjajaMore Manager`, theme `#4B0082`, logo visible
  and `200`, body background `rgb(255, 255, 255)`.
- `python verify_admin_answers.py`: `yes_unavailable`, `occasionally`, `elsewhere`, and the
  category UUID all render as readable values.
- Strapi log confirmed `migrated 20261124001200_add_other_category.js`.
- Backend: `npm test -- --runInBand` — 25 pass, 0 fail, 3 skipped.
- Customer and admin `npm run build`: passed.
- `impeccable detect --json` on changed UI targets: `[]`.
- `git diff --check`: clean except LF→CRLF warnings from the working tree.
- Customer deployed as `800d54ca.yvos-feedback.pages.dev`; assets are
  `index-BKr0c1Dd.js` and `index-sR-_bY_I.css`. Admin gateway rebuilt and served the
  branded bundle.

## S16 — Mobile fit and rating clarity

- Customer pages now fit 320–768px viewports: safe-area padding, zero-min grid children,
  constrained Turnstile/iframe widths, and visually hidden radio inputs no longer force
  horizontal scrolling.
- Star ratings fill cumulatively (selecting 4 fills 1–4); idle stars use a much lighter
  purple, and glyphs plus rating-group titles are larger for touch.
- Nested rating item legends were removed so labels such as `Cleanliness` appear once;
  the visit section title is now `What happened`.
- `checkoutType` and the visit `photos` field were removed from the shared contract and
  customer UI; photo upload remains on the product forms that still use it.

Verification:

- Red browser harness first reproduced overflow, duplicate labels, non-cumulative stars,
  small stars/titles, checkout type, and the visit photo input.
- `python verify_mobile_star_form.py`: green locally and on
  `https://yvos-feedback.pages.dev` at 320/360/390/430/768px.
- `node scripts/validate-contracts.mjs`: `contracts OK (version 1.1.0)`, 0 findings.
- Customer `npm run typecheck` and `npm run build`: passed.
- Backend `npm test -- --runInBand`: 25 pass, 0 fail, 3 skipped.
- `python verify_full_forms.py`: all four form types reached `/confirmation` with no page
  errors and valid payloads.
- `impeccable detect --json` on changed UI targets: `[]`.
- Customer deployed as `91d8da86.yvos-feedback.pages.dev`; assets are
  `index-DAvWzqHN.js` and `index-CwOBnu-b.css`.

---

A few things worth a second look:
- Is changing Docker daemon DNS acceptable given other projects share this daemon?
- Should T251 count as done after image build, or only after tailnet smoke passes?
- Should the commit include all staged admin and unstaged backend work, or be split by task?
