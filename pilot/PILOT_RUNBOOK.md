# Pilot runbook — T321 to T331

This file is the working record for the launch sprint. A section marked **Blocked**
has the procedure and a blank evidence record; it is not complete until the named
sign-off or drill has actually happened.

| Task | Status | Local artifact | Remaining proof |
|---|---|---|---|
| T321 Seed final categories and feedback categories | Done | `pilot/final-categories.json` | None |
| T322 Manager onboarding guide | Done | This file, “Manager onboarding” | None for the writing task |
| T323 Privacy notice legal checkpoint | Done | This file, “Privacy checkpoint”; `plan/NIGERIA_DATA_PROTECTION_RESEARCH.md` | None |
| T324 Two-week review template | Done | This file, “Two-week review” | None for the template task |
| T325 End-to-end rehearsal | Blocked | This file, “End-to-end rehearsal” | Real phone submission to dashboard and export |
| T326 Accessibility audit | Blocked | This file, “Accessibility audit” | Low-end Android with TalkBack |
| T327 Offline drill | Blocked | This file, “Offline drill” | Real mid-submission network cut |
| T328 Reboot drill | Blocked | This file, “Reboot drill” | Unattended return after Windows restart |
| T329 Final backup and restore drill | Blocked | This file, “Backup and restore drill” | Dated successful drill record |
| T330 Go/no-go checklist | Blocked | This file, “Go/no-go” | Every M0–M7 criterion ticked or waived in writing |
| T331 Launch and first real submission | Blocked | This file, “Launch verification” | Shop-floor scan and first real submission |

## Final categories and feedback categories (T321)

`pilot/final-categories.json` mirrors the product categories already seeded by
`backend/database/migrations/20261119000600_seed_product_categories.js` and the
feedback categories/statuses in `contracts/submission-rules.json`. The live list
is unchanged because store management signed the file and D8 in
`plan/DECISIONS.md` is closed.

**Sign-off record**

- Approved by: Store management
- Date: 2026-11-25
- Categories unchanged / changes applied: Categories unchanged
- Feedback categories unchanged / changes applied: Feedback categories unchanged
- D4 retention re-confirmed: Yes
- D8 closed in `plan/DECISIONS.md`: Yes

## Manager onboarding (T322)

**Goal:** a new manager can reach the dashboard, log in and complete the daily
triage routine without help.

1. Install Tailscale on your own device and sign in with the account invited by
   the store.
2. Complete the identity provider MFA when prompted. Tailnet membership is the
   only manager gate; never share the account or the device.
3. Confirm you can reach the tailnet host recorded as `TAILNET_HOST` in the
   deployment environment.
4. Open `https://<TAILNET_HOST>:8443`. Do not use the public Pages URL for
   management and do not route Strapi's `/admin` publicly.
5. Log in with the manager account. If the dashboard returns 403, confirm
   Tailscale is connected and that your login is in `MANAGER_EMAILS`.
6. Daily triage routine:
   - Open **Submissions** and filter to `new` and `urgent` first.
   - Read the reference, type, status, priority and photos; do not copy personal
     details into notes.
   - Set a status and priority, add a short note where useful, and move the item
     out of `new`.
   - Check **Suggestions** and confirm a match only when the same product is
     clearly intended.
   - Check **Analytics** for the day's rating distribution and top categories.
   - Export only when needed for the review; keep exports private.
7. Stop and report if a photo contains a person, face, receipt or document, or
   if a submission asks for a response. Removal requests are handled by
   reference number, not by customer identity.

**Verification:** a new manager follows the steps unaided and opens one
submission in under five minutes.

## Privacy checkpoint (T323)

**Status:** Done. D3 is closed with the applicable law confirmed from official
NDPC sources; evidence is in `plan/NIGERIA_DATA_PROTECTION_RESEARCH.md`.

- Applicable law: Nigeria Data Protection Act 2023 (Act No. 37), supplemented by
  the NDPC General Application and Implementation Directive (GAID) 2025.
- The wording in `customer/src/routes/PrivacyPage.tsx` and the consent line in
  `customer/src/routes/SubmissionPage.tsx` were approved on 2026-11-25.
- The notice covers collection, purpose, retention, viewers and removal by
  reference, including transient IPs at Cloudflare and Tailscale.
- The retention values in `.env` were confirmed against D4 and store policy on
  2026-11-25.
- Consent must remain affirmative and as easy to withdraw as to give; if the
  reference-based removal path cannot delete a record, do not claim an
  individual-rights process.

**Approval record**

- Applicable law: NDPA 2023 + GAID 2025; regulator NDPC
- Notice approved by: Project owner
- Date: 2026-11-25; law confirmed 2026-11-26
- D3 closed: Yes

## Two-week review (T324)

**Review window:** ____________________ to ____________________

| Metric | Week 1 | Week 2 | Source |
|---|---:|---:|---|
| Total non-spam submissions |  |  | Analytics overview |
| Missing product / suggestion / product feedback / experience |  |  | Analytics overview by type |
| New / under review / planned / resolved / declined |  |  | Analytics overview by status |
| Low / normal / high / urgent |  |  | Analytics overview by priority |
| Rating distribution 1–5 |  |  | Feedback analytics |
| Top feedback categories |  |  | Feedback analytics |
| Demand groups and ranked products |  |  | Product analytics |
| Spam submissions |  |  | Submission list |
| Scans by `src` tag |  |  | Reports / source filter |
| Exports performed and recipients |  |  | Audit log |

**Questions**

1. Did every real submission reach the dashboard without manual intervention?
2. Which categories or products were missing or confusing?
3. Did any photo contain a person, face, receipt or document?
4. Were urgent items noticed and actioned in time?
5. Did managers complete the daily triage routine?
6. Did the host stay available, and did backups complete every night?
7. Was any customer contact detail placed in free text?

**Go/no-go criteria**

- Go: at least one verified real submission, no unresolved privacy/legal
  blocker, daily triage completed, backups healthy, no unhandled urgent item.
- No-go: any M0–M7 criterion unmet without written waiver, an unreviewed
  personal-data exposure, or repeated host downtime.

## End-to-end rehearsal (T325)

**Status:** Blocked on a real phone, manager credentials and a real submission.

1. Scan the poster QR with the phone.
2. Choose a feedback type and submit one complete answer set with photos.
3. Confirm the reference appears on the phone.
4. Find the same reference in the dashboard.
5. Open detail, view the images, set status/priority and add a note.
6. Export the review CSV and confirm the row is present.
7. Record timing and any manual step.

**Record:** date ________; reference ________; phone ________; manual steps
________; result Pass / Fail.

## Accessibility audit (T326)

**Status:** Blocked on a real low-end Android device with TalkBack.

For each of the four flows, confirm: labels and errors are spoken; rating and
radio choices are reachable; the category select exposes its options; the
privacy link is reachable; the offline message is announced; the submit button
is reachable; the reference is readable after submission.

**Record:** device ________; Android version ________; TalkBack version
________; results per flow ________.

## Offline drill (T327)

**Status:** Blocked on a real mid-submission network cut.

1. Open the poster QR on the phone and start a form.
2. Fill several fields and add a photo.
3. Turn off mobile data and Wi-Fi before pressing submit.
4. Confirm the offline message says answers and photos are saved on the device.
5. Restore connectivity and reload the form.
6. Confirm the same answers and photo return and the reference is unchanged.
7. Submit and confirm the draft clears only after success.

Expected UI text: “You are offline. Your answers and photos are saved on this
device.” and “We could not send this right now. Your answers are still on this
page.”

**Record:** date ________; type ________; draft restored Yes / No; message
accurate Yes / No; result Pass / Fail.

## Reboot drill (T328)

**Status:** Blocked; no Windows restart was performed for this task.

1. Record current `docker compose ps` output.
2. Restart Windows normally; do not use Docker Desktop Reset/Clean/Purge.
3. Wait for Docker Desktop and scheduled tasks to recover unattended.
4. Run `.\scripts\smoke-test.ps1` and `.\scripts\check-logs.ps1`.
5. Confirm public portal, API, admin dashboard and nightly backup task.

**Record:** restart start ________; services healthy at ________; smoke
________; log review ________; manual interventions ________.

## Backup and restore drill (T329)

**Status:** Pass 2026-12-04 on the new host. The approved fallback pair
`20261126-213032` was restored with `-ConfirmRestore`; evidence in
`backups\restore-drill-20261204-072316.md`.

Use the procedure in the README “Backup and restore runbook”, then run
`.\scripts\backup.ps1` and `.\scripts\restore.ps1 -Drill` before any restore.
The destructive restore requires `-ConfirmRestore` and matched dump/upload
stamps from the same run.

**Record:** date 2026-12-04; dump stamp `20261126-213032`; uploads stamp
`20261126-213032`; start 07:23 local; finish 07:23 local; elapsed ~1 min; smoke
result Pass; restored reference `YVOS-2026-000200`; result Pass.

## Go/no-go (T330)

**Status:** Blocked.

| Milestone | Evidence | Status |
|---|---|---|
| M0 | `spikes/RESULTS.md`; D1–D10 closed | Verified |
| M1 | Cloudflare Pages tailnet; gateway matrix test | Verify |
| M2 | Contract, intake, reference, status history, permission tests | Verify |
| M3 | Image tests | Verify |
| M4 | Four flows, images, Turnstile, offline retry, confirmation, accessibility | Partially verified; T326 open |
| M5 | Dashboard operations | Verify |
| M6 | Insights and safe CSV export | Verify |
| M7 | Backups, successful restore drill, monitoring, alerts, retention, load test, security review | Partially verified; T329 and SMTP alerts outstanding |
| M8 | One store, live QR codes, two-week review, migration decision | Not met |

A waiver must name the criterion, reason, owner and expiry date. No waiver may
cover T329 or an unhandled personal-data exposure.

## Launch verification (T331)

**Status:** Blocked on shop-floor launch.

1. Confirm the poster QR resolves to the Pages origin with the right `src`.
2. Submit the first real feedback from a shopper phone.
3. Confirm the reference and the dashboard row.
4. Record the type, reference and time.
5. Run the smoke test and log review after launch.

**Record:** date ________; reference ________; dashboard seen Yes / No;
smoke ________; log review ________; result Pass / Fail.
