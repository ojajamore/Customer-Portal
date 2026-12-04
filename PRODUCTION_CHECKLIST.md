# Production checklist

Do not launch until every box below is checked and the named evidence is recorded.
The repository is **not launch-ready yet**: the restore drill and several real-device
drills are still open. D1–D10 are closed, including D3 with the applicable law named.
A waiver must name the criterion, reason, owner and expiry date; no waiver may cover
T329 or an unreviewed personal-data exposure.

## 1. Blocking decisions

- [x] D3: Nigeria Data Protection Act 2023 (Act No. 37) plus NDPC GAID 2025 closed
      on 2026-11-26; evidence in `plan/NIGERIA_DATA_PROTECTION_RESEARCH.md`. The
      wording in `customer/src/routes/PrivacyPage.tsx` and the consent line in
      `customer/src/routes/SubmissionPage.tsx` were approved on 2026-11-25.
- [x] D8: store management signed `pilot/final-categories.json` on 2026-11-25;
      no category changes required.
- [x] D10: Docker Desktop licence accepted for test-only pilot use on 2026-11-25;
      reassess before commercial or production use.
- [x] D4 retention values in `.env` were reconfirmed against store policy on
      2026-11-25.
- [ ] No open personal-data exposure; free text/photos contain no identity data and
      photos with people, faces, receipts or documents are removed.

## 2. Category management

- [ ] Manager login reaches `https://<TAILNET_HOST>:8443` and opens **Category settings**.
- [ ] Add a temporary category; confirm it appears in the table and in the audit log
      as `category.create`.
- [ ] Reload the shopper form and confirm the new category appears in
      `GET /api/public/categories` and in the category picker.
- [ ] Delete the temporary category; confirm it disappears from the customer form on
      reload and the audit log records `category.delete`.
- [ ] Try deleting a category referenced by a submission or demand group; confirm
      the API returns `409 CATEGORY_IN_USE` and the UI tells the manager to disable it.
- [ ] Confirm at least one active category always remains; deactivating or deleting
      the last active category returns `409 CATEGORY_LAST_ACTIVE`.
- [ ] Confirm reorder and active/inactive switches still write `category.update` audit rows.
- [ ] Confirm changes are visible without a customer app redeploy; the public
      category endpoint is `Cache-Control: no-store` and the customer fetch uses
      `cache: 'no-store'`.

## 3. Pre-deployment verification on this host

Run from the repository root unless a directory is named.

```powershell
node scripts/validate-contracts.mjs
cd backend; npx tsc -p tsconfig.json --pretty false; npm test; cd ..
cd admin; npm run typecheck; npm run build; cd ..
cd customer; npm run typecheck; npm run build; cd ..
docker compose config -q
```

- [ ] Contract validation exits 0.
- [ ] Backend typecheck exits 0 and `npm test` reports `fail 0`.
- [ ] Admin and customer typecheck/build exit 0.
- [ ] `docker compose config -q` exits 0.
- [ ] `git diff --check` reports no whitespace errors.
- [ ] No secrets are present in tracked files; `.env` remains git-ignored.

## 4. Deployment

- [ ] Run `.\scripts\backup.ps1` and keep the dump/upload stamp.
- [ ] Confirm `PORTAL_ORIGIN` is the real Pages origin and no `.env` value exposes a
      tailnet URL to the browser.
- [ ] Run `docker compose up -d --build`; after admin changes rebuild the gateway
      with `docker compose up -d --build gateway`.
- [ ] Deploy the customer build to Cloudflare Pages:
      `npx wrangler pages deploy customer\dist --project-name yvos-feedback --branch main`.
- [ ] Confirm `VITE_API_ORIGIN` is empty in production so browser calls stay same-origin.
- [ ] Confirm the Pages function secret `API_UPSTREAM_ORIGIN` points at the tailnet API.
- [ ] Confirm Strapi `/admin` is loopback-only and never tunnelled.
- [ ] Confirm `SMOKE_TEST_MODE` is not enabled on any externally reachable deployment.

## 5. Post-deployment verification

```powershell
.\scripts\smoke-test.ps1
.\scripts\gateway-matrix-test.ps1
.\scripts\check-logs.ps1 -All
```

- [ ] Smoke test passes, including CORS allow for `https://yvos-feedback.pages.dev`
      and CORS deny for an unrelated origin.
- [ ] Gateway matrix proves only `POST /api/public/submissions` and
      `GET /api/public/categories` are public; all other `/api/*` routes are denied.
- [ ] Anonymous `POST /api/manage/categories` and `DELETE /api/manage/category-settings/:id`
      return 403.
- [ ] Log review passes with no customer text, tokens or query strings in logs.
- [ ] `x-powered-by` is absent on public and admin responses.
- [ ] TLS and security headers are present on the Pages and tailnet admin surfaces.

## 6. Operations and access

- [ ] Tailnet MFA is enabled for every manager; only approved accounts are in
      `MANAGER_EMAILS`.
- [ ] A new manager completes the onboarding routine in `pilot/PILOT_RUNBOOK.md`
      unaided and opens one submission in under five minutes.
- [ ] SMTP credentials and alert destination are configured; urgent-alert mail is
      observed end to end.
- [ ] An external uptime monitor points at the public portal and API.
- [ ] Nightly backup, retention and digest cron jobs are observed in logs.
- [ ] Configure the encrypted `rclone` remote `r2crypt:yvos-backups` and confirm an
      offsite copy exists; local-only backups are not sufficient.
- [ ] Complete the reboot drill in `pilot/PILOT_RUNBOOK.md`; services return
      unattended and smoke/log review pass.
- [ ] Complete T317 rate-limit tuning with real traffic and confirm shared store NAT
      does not cause false positives.

## 7. Real-device and data drills

- [ ] T325: scan the poster QR on a real phone, submit with photos, find the reference
      in the dashboard, open detail, set status/priority and verify the CSV export row.
- [ ] T326: low-end Android with TalkBack passes all four flows; labels, errors,
      rating/radio choices, category options, privacy link, offline message, submit
      button and reference are announced/readable.
- [ ] T327: mid-submission network cut restores answers, photos and reference after
      connectivity returns; draft clears only after successful submit.
- [x] T329: run `.\scripts\restore.ps1 -Drill`, then perform the approved restore drill
      with matched dump/upload stamps and record a dated Pass result.
      Pass 2026-12-04: fallback pair `20261126-213032` restored on the new host;
      evidence in `backups\restore-drill-20261204-072316.md`.
- [ ] Confirm no `docker compose down -v` and no Docker Desktop Reset/Clean/Purge data.

## 8. Launch and pilot

- [ ] Print the poster QR from `qr-codes\manifest.json` and both price-placement sheets
      at 100% on the 205x295mm custom-A4 page:
      `posters\design_gilded-signal_in-store-shelf-strip-poster_20261201_100x35mm_16up-portrait-set1.pdf`
      and
      `posters\design_gilded-signal_in-store-shelf-strip-poster_20261201_100x35mm_16up-portrait-set2.pdf`.
      Each page has sixteen upright 100x35mm strips in two columns by eight rows; cut on
      the crop borders, no manual rotation. The single-up files are
      `posters\design_gilded-signal_in-store-shelf-strip-poster_20261201_100x35mm.pdf`
      (seven pages) and
      `posters\design_gilded-signal_in-store-shelf-strip-poster_20261201_100x35mm_set2.pdf`
      (sixteen pages), one message per page; the generic A5 file is
      `posters\design_evergreen_in-store-privacy-poster_20261201_a5.pdf`.
      Confirm the QR opens the Pages origin with the `poster` src.
- [ ] T330: tick every M0–M7 criterion in `pilot/PILOT_RUNBOOK.md` or record a valid
      written waiver; T329 and personal-data exposure cannot be waived.
- [ ] T331: submit the first real shop-floor feedback, confirm phone reference and
      dashboard row, then run smoke test and log review.
- [ ] Record the two-week review using the template in `pilot/PILOT_RUNBOOK.md`.
- [ ] Hold the post-pilot migration decision meeting using
      `pilot\post-pilot-migration.ics`.

## Current blocked tasks

| Task | Blocked on |
|---|---|
| T304 | External uptime monitor not activated |
| T305 | Funnel-stop alert drill not run |
| T306 | SMTP alert delivery not observed |
| T308 | Full submission/image round trip needs smoke credentials |
| T313 | Live JWT expiry needs manager login fixture |
| T315 | Free-text redaction endpoint |
| T317 | Real-traffic/NAT rate-limit tuning |
| T325 | Real phone → dashboard → export rehearsal |
| T326 | Low-end Android TalkBack audit |
| T327 | Real mid-submission offline drill |
| T328 | Windows reboot drill |
| T329 | Complete 2026-12-04 — see `backups\restore-drill-20261204-072316.md` |
| T330 | M0–M7 written go/no-go |
| T331 | Shop-floor launch and first real submission |
| Backups | `rclone` remote `r2crypt:yvos-backups` not configured |
