# Implementation Plan — Your Voice, Our Shelves

- **Source:** `Technical_Design_Document.md` v0.2 (M0–M8)
- **Plan version:** 1.0
- **Scope:** 17 sprints · 351 tasks · ≈ 58.5 focused hours
- **Constraint:** every task is scoped to 10 minutes or less, with an explicit "done when".

Track it visually in `sprint-board.html` (drag cards between columns; progress is saved in the browser).

---

## 1. What changed, and why

The design assumed an owned domain on Cloudflare. There is no domain and no budget, so the edge layer is replaced. Everything else in the TDD stands.

| TDD v0.2 | Free replacement | Consequence |
|---|---|---|
| `feedback.example.com` on Pages (custom domain) | `https://<project>.pages.dev` | Free, stable, always online. Custom domain dropped. |
| `api.example.com` via named Cloudflare Tunnel | Tailscale **Funnel** on port 443 → gateway :8080 | Public, auto-TLS, stable URL. Shoppers install nothing. Named tunnel needs a domain, so it is gone. |
| `admin.example.com` behind Cloudflare Access (MFA) | Tailscale **Serve** on port 8443, tailnet-only, plus Nginx identity-header check plus Strapi login | Stronger isolation than Access in one respect (the port is not on the internet at all). Managers must join the tailnet — free, 3 users included. |
| Cloudflare Access JWT validated in Strapi | `Tailscale-User-Login` header, trusted only from loopback, optional email allow-list, then Strapi JWT + `Manager` role | Same three-gate model, one gate changes vendor. |
| Cloudflare WAF + edge rate limiting | Nginx `limit_req` zones, Strapi validation, Turnstile, honeypot, application counters | No edge WAF. Limits are per-IP at the gateway; tune with real traffic. |
| Cloudflare R2 for encrypted backups | R2 (works without a domain) or a second physical disk | R2 is an S3 API, not a web host, so no domain is required. Keep it optional. |
| 4 containers (incl. `cloudflared`) | 3 containers: `postgres`, `strapi`, `gateway` + Tailscale as a host service | One less container. Tailscale must run on the host (not in Docker) so Serve can inject identity headers. |
| `server_name`-based vhosts in Nginx | Two listeners: 8080 public, 8081 admin | Hostnames no longer distinguish traffic, so the allow-list moves from `server_name` to port plus path. |
| CSP `connect-src` to `api.example.com` | `connect-src` to `https://<node>.<tailnet>.ts.net` | Update in `customer/public/_headers` and in the API CORS list. |
| Tunnel health notification | External uptime monitor on the public categories route | Tailscale Funnel has no built-in alerting. |

**Turnstile still works.** The widget is bound to the `pages.dev` hostname, and siteverify runs server-side on the API — no domain involved.

**What we give up, explicitly:** edge WAF and bot rules, Cloudflare Access as the MFA gate, a vanity hostname, and one click of dashboard visibility. Accepted for a pilot; all revisit-able if a domain is bought later (append S7 tasks 1:1).

---

## 2. Ground rules for executing this plan

1. **One task, one sitting, then stop.** Never start the next task because the current one is almost done.
2. **A task is complete only when its "done when" is literally true.** Not "looks right".
3. **Never run `docker compose down -v`** or Docker Desktop "Reset / Clean / Purge data". Both destroy the data volumes.
4. **Back up before any deploy** once real submissions exist.
5. **Do not skip S1.** The five spikes are the only cheap place to discover that the free stack does not do something.
6. **The contract file is the source of truth.** If a form and the backend disagree, the contract wins.
7. Tasks are ordered. Within a sprint, work top to bottom; across sprints, finish the sprint.

---

## 3. Sprint index

| Sprint | Name | Tasks | Budget | Goal |
|---|---|---|---|---|
| **S0** | Free-stack baseline and accounts | 10 | 1.7 h | Every free service exists and the host is ready. Nothing is built yet. |
| **S1** | Spikes (prove the free stack before building) | 28 | 4.7 h | All five spikes pass. If one fails, we change the architecture here, not in week six. |
| **S2** | Repository scaffold and shared contracts | 18 | 3.0 h | One repo, one contract file that the backend and both frontends read. |
| **S3** | Local infrastructure (three containers) | 20 | 3.3 h | postgres, strapi and gateway run healthy on the host with no cloud dependency. |
| **S4** | Data model | 25 | 4.2 h | All ten content types, extensions and indexes exist and Strapi boots clean. |
| **S5** | Intake API, workflow and manager auth | 38 | 6.3 h | A submission can be created safely, references are unique, and managers can read it back. |
| **S6** | Image pipeline | 20 | 3.3 h | Only real, re-encoded, metadata-free images reach private storage. |
| **S7** | Gateway and tailnet exposure | 23 | 3.8 h | Exactly two public routes exist; the dashboard is reachable only inside the tailnet. |
| **S8** | Customer portal | 41 | 6.8 h | Four mobile flows capture a submission end to end, on a real phone, on a weak network. |
| **S9** | Dashboard operations | 30 | 5.0 h | A manager can log in, triage, and act on submissions from a phone or laptop. |
| **S10** | Insights: demand, matching, analytics, export | 30 | 5.0 h | Managers see what customers want, with human confirmation and safe exports. |
| **S11** | Operations and hardening | 35 | 5.8 h | Backups restore for real, alerts fire, retention runs, and the security checklist is signed off. |
| **S12** | Pilot launch | 14 | 2.3 h | One store, live QR codes, a rehearsed plan for the first two weeks. |
| **S13** | Full-spec feedback forms | 5 | 0.8 h | All four contract-driven forms, shared store location, and the supplied category list are live. |
| **S14** | OjajaMore launch refinements | 4 | 0.7 h | Live validation works, no contact details are collected, option choices are compact, and the portal carries OjajaMore branding. |
| **S15** | Manager polish and category coverage | 5 | 0.8 h | Radio options readable, Other selectable, manager UI branded, and stored answers shown in plain language. |
| **S16** | Mobile fit and rating clarity | 5 | 0.8 h | Customer pages fit small phones, ratings are readable and cumulative, and obsolete visit fields are gone. |

**Total:** 351 tasks ≈ 58.5 hours of focused work (~10 working days at 6 focused hours a day).

---

## 4. The tasks

### S0 — Free-stack baseline and accounts

**Goal:** Every free service exists and the host is ready. Nothing is built yet.

**Budget:** 10 tasks × 10 min ≈ 1.7 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T001 | Record decisions D1-D10 in plan/DECISIONS.md | File lists all 10 rows with the chosen answer (no domain, Windows host, strict anonymity, English only, email alerts). |
| T002 | Create Cloudflare account (free) and store credentials in a password manager | Dashboard reachable; credentials saved. |
| T003 | Install Tailscale on the Windows host and sign in to the free personal plan | tailscale status lists this PC as connected. |
| T004 | Enable HTTPS certificates and Funnel in the Tailscale admin console | DNS page shows HTTPS enabled; Access controls grants the funnel node attribute to this device. |
| T005 | Create Cloudflare Pages project yvos-feedback and deploy a one-line index.html | https://yvos-feedback.pages.dev returns 200. |
| T006 | Create a Turnstile widget for yvos-feedback.pages.dev and store site + secret keys | Widget is live; both keys recorded. |
| T007 | Create private R2 bucket yvos-backups and a bucket-scoped API token | rclone lsd lists the bucket (or skip is recorded as a known gap). |
| T008 | Create a free external uptime monitor, paused for now | Monitor exists with the categories URL as its target. |
| T009 | Confirm Docker Desktop runs Linux containers and record its licence status | docker run --rm hello-world succeeds; licence note written down. |
| T010 | Confirm Node 22, npm and git are installed on the host | node -v, npm -v and git --version all print versions. |

### S1 — Spikes (prove the free stack before building)

**Goal:** All five spikes pass. If one fails, we change the architecture here, not in week six.

**Budget:** 28 tasks × 10 min ≈ 4.7 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T011 | Write spikes/echo/server.mjs: tiny HTTP server on 8099 echoing method, headers and body | curl http://127.0.0.1:8099 returns the echo payload. |
| T012 | Start the echo server and expose it with tailscale funnel on port 443 | Funnel prints a public https URL. |
| T013 | Open the funnel URL from a phone on mobile data | Response renders; X-Forwarded-For carries the phone's real public IP. |
| T014 | Add spikes/echo/index.html: a 20-line page that POSTs JSON to the funnel URL | Page posts and renders the echoed JSON. |
| T015 | Deploy the echo page to Pages and repeat the POST from the phone | Cross-origin POST returns 200. |
| T016 | Verify the CORS preflight from the Pages origin | OPTIONS returns the allow-origin header for https://yvos-feedback.pages.dev. |
| T017 | Add Turnstile to the echo page and verify the token server-side with siteverify | Good token passes; garbage token is rejected. |
| T018 | Write the Spike 1 result into spikes/RESULTS.md | Pass/fail plus exact URLs and config recorded. |
| T019 | Scaffold spikes/strapi-probe with create-strapi-app (TypeScript, no install) | Project builds locally. |
| T020 | Write a minimal Dockerfile for the probe and run it with NODE_ENV=production | Container starts and logs a listening server. |
| T021 | Log in to http://localhost:1337/admin in production mode | Admin panel loads and accepts login, or the failing cookie setting is documented. |
| T022 | Put Nginx in front of the probe on 8081 and hit /_health | /_health returns 204 and access logs show the forwarded client IP. |
| T023 | Confirm admin login still works through the proxy | Login succeeds through Nginx; proxy/cookie settings noted. |
| T024 | Write the Spike 2 result into spikes/RESULTS.md | Working config values recorded for reuse. |
| T025 | Expose a header-dump server on tailnet port 8443 with tailscale serve | A private https URL is printed. |
| T026 | Open the 8443 URL from another tailnet device and inspect the identity headers | Tailscale-User-Login is present with the signed-in account. |
| T027 | Open the public 443 funnel URL and confirm no identity headers arrive | Headers are absent, proving public traffic cannot impersonate a tailnet user. |
| T028 | Send a forged Tailscale-User-Login header from outside the tailnet | The forged value is stripped or ignored, so the header can be trusted behind Serve. |
| T029 | Write the Spike 3 result into spikes/RESULTS.md | Header names and trust rules recorded. |
| T030 | Scaffold spikes/refine-probe with create refine-app (Vite + React + Ant Design) | Dev server runs. |
| T031 | Write a custom dataProvider getList against a static JSON fixture | Table renders fixture rows. |
| T032 | Add a minimal list and edit page to the probe | Editing a row in the UI updates the fixture payload. |
| T033 | Add an authProvider with login, check and getIdentity stubs | Unauthenticated visits redirect to the login page. |
| T034 | Record the Spike 4 effort estimate in spikes/RESULTS.md | Hours estimated for the real provider, compared with the TDD assumption. |
| T035 | Collect 5 real phone photos into spikes/images (one with GPS EXIF) | exiftool or sharp metadata shows GPS on at least one file. |
| T036 | Write spikes/images/strip.mjs: rotate, strip metadata, re-encode to WebP q80 | Script writes processed files. |
| T037 | Assert the outputs carry no EXIF or GPS blocks | sharp metadata reports no exif; file sizes drop substantially. |
| T038 | Record the Spike 5 size-before/after table in spikes/RESULTS.md | Typical photo lands under 500 KB after client resize plus server re-encode. |

### S2 — Repository scaffold and shared contracts

**Goal:** One repo, one contract file that the backend and both frontends read.

**Budget:** 18 tasks × 10 min ≈ 3.0 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T039 | git init and write .gitignore (env, node_modules, dist, backups, .tmp, uploads) | git status shows no build or secret files. |
| T040 | Add .dockerignore files at root and for backend, customer and admin | Each context excludes .env, node_modules, dist and .tmp. |
| T041 | Write .env.example for the free stack (no Cloudflare Access or tunnel vars) | File lists DB, Strapi keys, Turnstile, tailnet origin, SMTP and retention values. |
| T042 | Write README skeleton: ports, URLs, commands, forbidden commands | README states 8080 public, 8081 admin, 1337 local Strapi admin. |
| T043 | Create contracts/submission-rules.json with version and top-level shape | File parses with JSON.parse. |
| T044 | Add enums.type, enums.status and enums.priority to the contract | Values match TDD section 11.2. |
| T045 | Add enums.purchaseFrequency and enums.feedbackCategory | Values match TDD section 11.2. |
| T046 | Add the shared length-limits object | productName 120, comments 2000, description 1000, brand 80. |
| T047 | Add the missing_product validation row | Required and optional fields match the TDD matrix. |
| T048 | Add the product_suggestion validation row | Required and optional fields match the TDD matrix. |
| T049 | Add the product_feedback validation row | Required and optional fields match the TDD matrix. |
| T050 | Add the shopping_experience validation row | Required and optional fields match the TDD matrix. |
| T051 | Add the statusTransitions map | Every transition shown in TDD 11.4 is present, including reopens. |
| T052 | Add the sourceTags allow-list for QR tags | Unknown src values can be rejected by a single lookup. |
| T053 | Write contracts/schema.json describing the contract file | Schema validates the contract. |
| T054 | Write scripts/validate-contracts.mjs (shape, enum coverage, matrix completeness) | Script exits non-zero on a broken contract. |
| T055 | Run the validator and fix any findings | node scripts/validate-contracts.mjs exits 0. |
| T056 | Commit the scaffold and contracts | One commit on main with a clear message. |

### S3 — Local infrastructure (three containers)

**Goal:** postgres, strapi and gateway run healthy on the host with no cloud dependency.

**Budget:** 20 tasks × 10 min ≈ 3.3 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T057 | Create docker-compose.yml with the project name and logging anchor | docker compose config parses the file. |
| T058 | Add the postgres service with healthcheck and memory limit | Service starts and pg_isready passes. |
| T059 | Add strapi environment part 1: database connection and Strapi keys | Values read from .env variables only. |
| T060 | Add strapi environment part 2: upload dir, CORS, Turnstile, tailnet origin | No secret is hard-coded in the compose file. |
| T061 | Add strapi volumes, localhost-only port and healthcheck | 127.0.0.1:1337 only; healthcheck defined. |
| T062 | Add the gateway service publishing 127.0.0.1:8080 and 127.0.0.1:8081 | Compose validates; ports bound to loopback only. |
| T063 | Add named volumes and the fixed-subnet bridge network | Volumes are yvos_postgres_data and yvos_private_uploads. |
| T064 | Write scripts/new-env.ps1 to generate .env from .env.example with 8 random secrets | Running it produces a complete .env and refuses to overwrite an existing one. |
| T065 | Write backend/Dockerfile build stage (node 22 + vips + build deps) | Image builds past the dependency layer. |
| T066 | Write backend/Dockerfile runtime stage: non-root, pre-created upload dir | Container runs as node and owns /opt/app/private-uploads. |
| T067 | Write gateway/Dockerfile skeleton: admin build stage plus nginx stage | Placeholder build succeeds until admin exists. |
| T068 | Create %UserProfile%\.wslconfig with 4GB memory, 2 processors, 2GB swap | wsl --shutdown then docker info shows the new limits. |
| T069 | Disable sleep and set the High Performance power plan | powercfg query shows sleep disabled. |
| T070 | Create a Task Scheduler job at logon that runs docker compose up -d | Job exists, runs with no window, and is set to retry on failure. |
| T071 | Run docker compose config and fix every warning | Command exits 0 with resolved values. |
| T072 | First docker compose up -d --build for postgres and strapi | Both containers reach healthy. |
| T073 | Confirm docker compose ps shows all services healthy | No container in restart loop. |
| T074 | Pin the postgres, nginx and node image tags | No floating tags remain in Dockerfiles or compose. |
| T075 | Document the forbidden commands in README (down -v, Docker Desktop reset) | Warning is visible at the top of the README. |
| T076 | Commit the infrastructure | Compose, Dockerfiles, scripts and README in one commit. |

### S4 — Data model

**Goal:** All ten content types, extensions and indexes exist and Strapi boots clean.

**Budget:** 25 tasks × 10 min ≈ 4.2 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T077 | Set draftAndPublish disabled for all content types | New types have no draft state in admin. |
| T078 | Write the Branch schema | name, code (unique), active. |
| T079 | Write the ProductCategory schema | name, slug (unique), active, sortOrder. |
| T080 | Write Submission part 1: reference, clientRequestId, type | Both identifiers are unique in the schema. |
| T081 | Write Submission part 2: productName, brand, category | Length limits match the contract. |
| T082 | Write Submission part 3: description, purchaseFrequency, rating, feedbackCategory, comments | Enums reference the contract values. |
| T083 | Write Submission part 4: status, priority, branch, demandGroup | Relations and enums resolve in admin. |
| T084 | Write Submission part 5: isSpam, source, normalizedName, matchProcessedAt | Fields exist and default correctly. |
| T085 | Write the SubmissionImage schema | storagePath, mimeType, sizeBytes, width, height, sha256, removedAt, submission relation. |
| T086 | Write the ProductDemandGroup schema | canonicalName, normalizedName, brand, category, status, notes. |
| T087 | Write the MatchSuggestion schema | submission, demandGroup, score, status, reviewedBy, reviewedAt. |
| T088 | Write the ManagementNote schema | submission, author, body. |
| T089 | Write the StatusHistory schema | submission, fromStatus, toStatus, changedBy, reason. |
| T090 | Write the AuditLog schema | actor, action, entityType, entityId, summary. |
| T091 | Write the ReferenceCounter schema | year (unique) and lastValue. |
| T092 | Add a migration enabling pg_trgm and unaccent | Both extensions listed in psql \dx after restart. |
| T093 | Add the Submission index migration part 1 (status, type, priority, createdAt) | Indexes visible in psql \d submissions. |
| T094 | Add the trigram index on normalizedName | GIN trigram index exists and is used by a similarity query. |
| T095 | Add the Submission index migration part 2 (category, branch, demandGroup, isSpam, matchProcessedAt) | All listed indexes exist. |
| T096 | Add the MatchSuggestion and StatusHistory indexes | Both index sets exist. |
| T097 | Bootstrap seed for the single pilot Branch | One branch row exists after boot. |
| T098 | Bootstrap seed for ProductCategory list | Categories exist with slugs and sortOrder. |
| T099 | Make both seeds idempotent | Restarting does not duplicate rows. |
| T100 | Verify tables and relations in psql | Every content type has a table with expected columns. |
| T101 | Commit the data model | Schema, migrations and seeds in one commit. |

### S5 — Intake API, workflow and manager auth

**Goal:** A submission can be created safely, references are unique, and managers can read it back.

**Budget:** 38 tasks × 10 min ≈ 6.3 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T102 | Disable Strapi generated routes for Submission | GET /api/submissions returns 404. |
| T103 | Create the public route file for /api/public/categories | Route resolves to our controller only. |
| T104 | Implement the categories controller with Cache-Control 300 | Returns id, name, slug for active categories only. |
| T105 | Write the contract loader service | Contract is read and shape-checked once at boot. |
| T106 | Validation helper: reject unknown and forbidden fields | Extra property produces a 400 with details. |
| T107 | Validation helper: required fields and length limits | Boundary values at limit pass, over-limit fails with the field name. |
| T108 | Validation helper: apply the per-type matrix | Each of the four types enforces its own row. |
| T109 | Turnstile verification service, fail closed | Network error to Cloudflare rejects the submission. |
| T110 | Honeypot handling with fake success | Filled website field returns 201 and stores nothing. |
| T111 | Validate the source tag against the allow-list | Unknown src is dropped or rejected without failing the request. |
| T112 | Reference generator using the ReferenceCounter row in a transaction | Format YVOS-YYYY-NNNNNN and no gaps under load. |
| T113 | Idempotency check on clientRequestId | Replaying a request returns the original reference, no second row. |
| T114 | Intake service skeleton with a single transaction boundary | Every write happens inside one transaction. |
| T115 | Intake: create Submission plus StatusHistory null to new | One history row per created submission. |
| T116 | Intake: set server-owned defaults (status, priority, branch, isSpam) | Client-supplied values are ignored. |
| T117 | Intake controller: multipart parsing with explicit limits | Oversize parts are rejected before the service runs. |
| T118 | Intake response and error envelope | 201 with reference and createdAt; errors match the documented shape. |
| T119 | Write the shared error-code helper | All error paths use the same helper. |
| T120 | Status transition service using the contract map | An illegal transition returns 400. |
| T121 | Status history document middleware | Any status change writes a history row, including edits from the Strapi admin panel. |
| T122 | Register middlewares in the Strapi bootstrap | Middleware runs on startup and logs registration. |
| T123 | Priority rules: food_safety becomes urgent | Matching category sets priority and marks the alert flag. |
| T124 | Add the alert enqueue hook stub | Hook is called after commit, never inside the transaction. |
| T125 | Add the matcher enqueue hook stub | New submissions queue for matching without blocking the response. |
| T126 | Manager auth middleware: require the Tailscale identity header | Missing header returns 403 on /api/manage/*. |
| T127 | Manager auth middleware: optional email allow-list from env | A non-listed identity is rejected when the list is set. |
| T128 | Manager auth middleware: Strapi JWT plus Manager role | Valid identity without a Manager role is rejected. |
| T129 | Create the manage submissions list endpoint | Returns flat JSON with documentId identifiers. |
| T130 | Add list filters: type, status, priority, category, date range | Each filter changes the result set correctly. |
| T131 | Add list search, hasImages and isSpam filters | q matches product name and comments only. |
| T132 | Add pagination and sort to the list endpoint | page, pageSize and sort behave as documented. |
| T133 | Seed Manager role and its permissions | Manager has no generated-route permissions, only custom routes. |
| T134 | Harden bootstrap: public registration off, no public permissions | Anonymous cannot read any content type. |
| T135 | Test: validation matrix per type | Four passing cases, each type's required set enforced. |
| T136 | Test: forbidden and server-owned fields rejected | status, priority, reference, branch, demandGroup and isSpam all rejected from clients. |
| T137 | Test: idempotent retry and concurrent reference uniqueness | Twenty parallel submissions yield twenty unique references. |
| T138 | Test: permission matrix | Anonymous is denied read, update and delete. |
| T139 | Commit backend core | Green tests plus one commit. |

### S6 — Image pipeline

**Goal:** Only real, re-encoded, metadata-free images reach private storage.

**Budget:** 20 tasks × 10 min ≈ 3.3 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T140 | Add file-type and sharp dependencies to the backend | Both resolve inside the container. |
| T141 | Write the magic-byte sniffing helper for jpeg, png and webp | A renamed .txt is detected as not-an-image. |
| T142 | Reject svg, gif and multi-frame files | Each returns 415. |
| T143 | Add the pixel-bomb guard | A huge-dimension file is rejected before decode. |
| T144 | Write the re-encode helper: rotate, strip metadata, output webp or jpeg | Output has no EXIF block. |
| T145 | Write the storage path helper YYYY/MM/uuid.ext | Original filenames never touch disk. |
| T146 | Implement atomic file write with cleanup on failure | A forced failure leaves no file behind. |
| T147 | Wire the pipeline into the intake service before commit | Submission is not written until all images succeed. |
| T148 | Create SubmissionImage rows with hash and dimensions | Row values match the stored file. |
| T149 | Enforce 3 files, 5MB per file and 12MB per request in both Nginx and Strapi | Each limit returns the documented code. |
| T150 | Implement the authenticated image stream endpoint | A manager-only route returns the bytes. |
| T151 | Set image response headers | Content-Type, nosniff and private no-store are present. |
| T152 | Implement image removal with audit logging | File is deleted, removedAt set, AuditLog row written. |
| T153 | Add the daily upload quota counter and 70 percent alert hook | Counter increments and the hook fires at the threshold. |
| T154 | Ignore client-supplied MIME and filenames entirely | A spoofed Content-Type changes nothing. |
| T155 | Test: GPS and EXIF removed from a real phone photo | Processed file metadata contains no GPS. |
| T156 | Test: polyglot and renamed non-image rejected or re-encoded | No original bytes are served back. |
| T157 | Test: oversize, too many files, and orphan cleanup | No partial rows or files after failures. |
| T158 | Test: unauthenticated image fetch fails | 401 or 403 with no bytes leaked. |
| T159 | Commit the image pipeline | All image tests green. |

### S7 — Gateway and tailnet exposure

**Goal:** Exactly two public routes exist; the dashboard is reachable only inside the tailnet.

**Budget:** 23 tasks × 10 min ≈ 3.8 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T160 | Write gateway/snippets/proxy.conf | Forwarded headers set, timeouts defined. |
| T161 | Write gateway/snippets/security-headers.conf | CSP, nosniff, frame deny, referrer and permissions policies present. |
| T162 | Write the template header: resolver, real IP trust from loopback, anonymous log format | Direct callers cannot spoof the client IP. |
| T163 | Define the three limit_req zones | submit, login and manage zones exist. |
| T164 | Public listener 8080: exact route for POST /api/public/submissions | Only POST and OPTIONS allowed. |
| T165 | Public listener: exact route for GET /api/public/categories | Only GET and OPTIONS allowed. |
| T166 | Public listener: everything else 404, unknown host 444 | /api/manage and /admin return 404 here. |
| T167 | Admin listener 8081: login and me routes | Only POST /api/auth/local and GET /api/users/me. |
| T168 | Admin listener: manage routes and a catch-all 404 for /api/ | register, forgot-password and upload are blocked. |
| T169 | Admin listener: static SPA locations with cache headers | Hash assets are immutable; index.html is no-store. |
| T170 | Admin listener: reject requests without Tailscale-User-Login | Direct 8081 calls from the LAN get 403. |
| T171 | Publish the public listener with tailscale funnel on 443 | Public URL serves the two routes and 404s everything else. |
| T172 | Publish the admin listener with tailscale serve on 8443 | URL works from a tailnet device and is unreachable off-tailnet. |
| T173 | Update compose to expose 8080 and 8081 inside the container | Both listeners answer locally. |
| T174 | Set CORS and CSP to the exact pages.dev and ts.net origins | No wildcard origins remain anywhere. |
| T175 | Write scripts/gateway-matrix-test.ps1 part 1: public assertions | Script asserts the two 200s and the blocked paths. |
| T176 | Matrix test part 2: admin assertions | Script asserts login route and blocked API paths. |
| T177 | Matrix test part 3: unknown path and missing-identity checks | Script exits non-zero on any deviation. |
| T178 | Run the matrix test until green | All assertions pass against the live stack. |
| T179 | Confirm Turnstile siteverify sees the real client IP through the funnel | Cloudflare returns success for a token generated on a phone. |
| T180 | Confirm the submit rate limit returns 429 after a burst | Eleventh request in a minute is limited. |
| T181 | Write the tailnet onboarding note for managers (install, sign in, accept invite) | Note is in README and takes under five minutes to follow. |
| T182 | Commit the gateway configuration | Gateway files, matrix test and notes committed. |

### S8 — Customer portal

**Goal:** Four mobile flows capture a submission end to end, on a real phone, on a weak network.

**Budget:** 41 tasks × 10 min ≈ 6.8 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T183 | Scaffold customer/ with Vite, React and TypeScript | npm run dev serves a page. |
| T184 | Add react-hook-form and a contract import alias | Importing the contract from customer/ type-checks. |
| T185 | Write base styles and design tokens, mobile first | Layout is readable at 360px wide. |
| T186 | Set up routes: landing, submit by type, confirmation | All four type routes render a placeholder. |
| T187 | Write the API client with timeout and error mapping | Each documented status maps to a message. |
| T188 | Categories loader with localStorage cache | Second visit renders before the network resolves. |
| T189 | Add the bundled fallback category list | Offline first visit still lets the user pick a category. |
| T190 | Build the landing page with four choice cards | Each card routes to its form. |
| T191 | Build the form shell: heading, progress, back, submit | Shell is reusable across all four types. |
| T192 | Write the rules adapter mapping the matrix to react-hook-form | Changing the contract changes validation without code edits. |
| T193 | missing_product form fields | Fields and requirements match its matrix row. |
| T194 | product_suggestion form fields | Fields and requirements match its matrix row. |
| T195 | product_feedback form fields | Fields and requirements match its matrix row. |
| T196 | shopping_experience form fields | Fields and requirements match its matrix row. |
| T197 | Conditional field rendering and hidden-field clearing | Switching type never submits a forbidden field. |
| T198 | Character counters and inline error messages | Errors appear next to the field and are announced. |
| T199 | Image picker capped at three files | Fourth file is refused with a message. |
| T200 | Client-side resize and compress to 1600px q0.8 | A 5MB photo uploads under 500KB. |
| T201 | Thumbnails, remove buttons and the no-people warning copy | Removing a thumbnail frees the slot. |
| T202 | Integrate the Turnstile widget | Token is present at submit time. |
| T203 | Handle Turnstile expiry and re-challenge on retry | Waiting out the token still allows a successful submit. |
| T204 | Add the honeypot field, hidden from users and screen readers | Field is aria-hidden and skipped in tab order. |
| T205 | Generate clientRequestId once per form and reuse it on retry | Two submits of the same form produce one submission. |
| T206 | Persist the draft in localStorage | Reloading restores fields and thumbnails. |
| T207 | Detect offline and show the retry message | Form keeps the draft and explains what happened. |
| T208 | Wire the submit flow and 201 handling | Success routes to confirmation with the reference. |
| T209 | Build the confirmation screen | Shows the reference, a short thank-you and a done button. |
| T210 | Add the duplicate-submit guard | Button disables while in flight. |
| T211 | Add the privacy notice page and consent line | Link is reachable from every form. |
| T212 | Capture and validate the ?src= QR tag | Unknown values are ignored client-side and rejected server-side. |
| T213 | Map every error status to a helpful message | 400, 403, 413, 415, 429 and 503 each have distinct copy. |
| T214 | Accessibility pass: labels, focus order, landmarks | Tab order matches visual order on all four forms. |
| T215 | Contrast and focus-visible pass | All text meets WCAG AA contrast. |
| T216 | Run axe on all four forms and fix findings | Zero serious or critical violations. |
| T217 | Write customer/public/_headers with the final CSP | CSP allows only pages.dev static assets, the Ts.net API and Turnstile. |
| T218 | Build and deploy to Pages with wrangler | Live pages.dev URL serves the new build. |
| T219 | Test on a real phone over mobile data | A full submission succeeds and shows a reference on the full-spec deployment. |
| T220 | Test on throttled 3G and check bundle size | First meaningful paint under three seconds on Slow 3G. |
| T221 | Respect prefers-color-scheme | Text remains readable in both schemes. |
| T222 | Fix the round-one findings | No open blocker from the phone tests. |
| T223 | Commit and note the deploy command in the README | Portal commit merged; deploy steps documented. |

### S9 — Dashboard operations

**Goal:** A manager can log in, triage, and act on submissions from a phone or laptop.

**Budget:** 30 tasks × 10 min ≈ 5.0 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T224 | Scaffold admin/ with Vite, React, Refine and Ant Design | Dev server runs with the Refine shell. |
| T225 | Custom dataProvider: getList | Table loads real submissions. |
| T226 | Custom dataProvider: getOne | Detail request returns a flat record. |
| T227 | Custom dataProvider: create and update | Edits persist through the manage routes. |
| T228 | Custom method wrapper for status, notes and merges | Non-CRUD calls return parsed data. |
| T229 | authProvider: login against Strapi users | Valid credentials set the session. |
| T230 | authProvider: check, getIdentity and logout | Refresh keeps the session; logout clears it. |
| T231 | authProvider: checkError redirects on 401 | Expired token returns to login. |
| T232 | Write the httpClient with JWT and the admin base URL | No absolute API URLs are hard-coded outside it. |
| T233 | Build the app shell, layout and routes | All planned pages are reachable in the sidebar. |
| T234 | Build the login page | Error states for wrong credentials are shown. |
| T235 | Submissions list columns | Reference, type, status, priority, created and category visible. |
| T236 | List filters: type, status, priority, category, date range | Filters combine correctly. |
| T237 | Search plus hasImages and isSpam filters | Search matches product name and comments. |
| T238 | Sort and pagination wiring | Server-side page and sort reflected in the URL. |
| T239 | Detail drawer: fields panel | All captured fields render as text, never as HTML. |
| T240 | Detail drawer: image thumbnails | Images load for authorised users only. |
| T241 | Authenticated blob image viewer | Full-size image opens without exposing a public URL. |
| T242 | Detail drawer: status history timeline | Every transition shows actor, time and reason. |
| T243 | Notes list and composer | A new note appears without a full reload. |
| T244 | Status change dialog limited to allowed transitions | Illegal target statuses are not offered. |
| T245 | Priority change control | Change persists and is audit-logged. |
| T246 | Spam toggle with confirmation | Spam submissions hide from default lists. |
| T247 | Error toasts and empty states | No blank screens on failure. |
| T248 | Loading skeletons | Lists and drawers show structure while loading. |
| T249 | Role gate for Manager only | Non-manager accounts see no manage routes. |
| T250 | Audit the dashboard for raw HTML rendering of customer text | No dangerouslySetInnerHTML anywhere in the app. |
| T251 | Build the admin into the gateway image | Gateway serves the built SPA from the image. |
| T252 | Deploy and smoke test through the 8443 tailnet URL | Login, list, detail and status change all work. |
| T253 | Commit the dashboard operations pages | One commit, README updated with the admin URL. |

### S10 — Insights: demand, matching, analytics, export

**Goal:** Managers see what customers want, with human confirmation and safe exports.

**Budget:** 30 tasks × 10 min ≈ 5.0 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T254 | Demand groups list endpoint | Returns groups with computed counts. |
| T255 | Demand groups create and edit endpoints | Canonical name changes update normalizedName. |
| T256 | Demand group merge endpoint | Submissions move and the source group is marked merged. |
| T257 | Normalisation service for product names and brands | Accents, punctuation, casing and size tokens are handled. |
| T258 | Matcher job: fetch candidates with pg_trgm similarity | Only unprocessed missing_product and product_suggestion rows are scanned. |
| T259 | Scoring with brand and category boosts | Same brand and category rank above string-only matches. |
| T260 | Create up to three MatchSuggestion rows | Each row stores its score and status suggested. |
| T261 | Set matchProcessedAt and register the cron | Job runs on schedule and does not re-process rows. |
| T262 | Match suggestion queue endpoint | Returns pending suggestions with compared text. |
| T263 | Confirm suggestion endpoint | Submission joins the group and the suggestion is marked confirmed. |
| T264 | Reject suggestion endpoint | Suggestion is marked rejected and never re-suggested automatically. |
| T265 | Create-new-group from a suggestion | New group created, submission attached, suggestion confirmed. |
| T266 | Test the Milo fixture set | Milo cereal, Milo drink and Milo powder behave as designed. |
| T267 | Test that nothing is ever auto-merged | No code path merges without a reviewer. |
| T268 | Analytics overview endpoint | Counts by type, status and priority plus 30-day trend. |
| T269 | Analytics products endpoint | Ranked demand with weekly trend. |
| T270 | Analytics feedback endpoint | Rating distribution and top feedback categories. |
| T271 | Demand page: ranked list and trend | Ordering matches the API. |
| T272 | Match review queue UI with side-by-side scores | Confirm, reject and create-new all work from the UI. |
| T273 | Merge and split controls | Merging groups keeps counts consistent. |
| T274 | Feedback analysis page with charts | Charts render from the feedback endpoint. |
| T275 | Overview page KPIs and 30-day trend | Numbers reconcile with the submissions list. |
| T276 | CSV export endpoint | Honours the date range and the manager role. |
| T277 | CSV formula-injection sanitisation | Cells starting with = + - @ tab or CR are prefixed. |
| T278 | Export row limit and audit log entry | Export is capped and recorded in AuditLog. |
| T279 | Reports page with date range and download | File opens cleanly in Excel. |
| T280 | Test export injection neutralisation | A crafted product name cannot execute in a spreadsheet. |
| T281 | Category settings page, disable and reorder only | No delete action exists in the UI. |
| T282 | Audit log viewer page | Filter by actor, action and date. |
| T283 | Commit the insights milestone | All insight tests green. |

### S11 — Operations and hardening

**Goal:** Backups restore for real, alerts fire, retention runs, and the security checklist is signed off.

**Budget:** 35 tasks × 10 min ≈ 5.8 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T284 | backup.ps1 part 1: paths, timestamp and error handling | Script creates the backups folder and fails loudly. |
| T285 | backup.ps1 part 2: pg_dump via docker exec and docker cp | Dump file is non-trivial in size and restorable. |
| T286 | backup.ps1 part 3: uploads tar via a read-only volume | Archive lists the expected upload files. |
| T287 | backup.ps1 part 4: encrypted offsite copy | Remote listing shows the encrypted object, or the skip is documented. |
| T288 | backup.ps1 part 5: prune older than 14 days with logging | Run leaves exactly the expected files. |
| T289 | Schedule the nightly backup task | Task Scheduler shows last run success. |
| T290 | restore.ps1 part 1: stop strapi and gateway only | Database container stays up. |
| T291 | restore.ps1 part 2: pg_restore clean and if-exists | Restored tables match the dump. |
| T292 | restore.ps1 part 3: extract uploads back into the volume | Image files are readable after restore. |
| T293 | restore.ps1 part 4: start services and smoke test | Sample submissions with images open in the dashboard. |
| T294 | Run the full restore drill and time it | Documented end-to-end time under target. |
| T295 | Write the restore runbook in the README | A second person could follow it unaided. |
| T296 | Retention job: expired images | Images past the image retention window are removed with their files. |
| T297 | Retention job: old submissions | Submissions past the submission window are anonymised or deleted. |
| T298 | Retention job: spam purge | Spam older than the spam window is removed. |
| T299 | Retention job: audit log vacuum | Audit rows beyond policy are pruned. |
| T300 | Add and test a dry-run flag for retention | Dry run reports counts and deletes nothing. |
| T301 | Urgent email alert on food_safety submissions | Email arrives within a minute of submission. |
| T302 | Keep free text out of alert emails | Email contains reference, type and priority only. |
| T303 | Optional daily digest toggle | Disabled by default and documented. |
| T304 | Activate the external uptime monitor on the categories route | Monitor reports up and alerts on failure. |
| T305 | Add a host and tailnet down alert | Stopping the funnel triggers an alert. |
| T306 | Disk usage monitor with a 70 percent alert | Threshold alert fires in testing. |
| T307 | Log redaction review | No IP addresses or customer text in Nginx or Strapi logs. |
| T308 | Write scripts/smoke-test.ps1 | Checks health, categories, a test submission and an image round trip. |
| T309 | Write scripts/deploy.ps1: backup, build, up, test | One command performs a safe deploy. |
| T310 | Pin every image by digest | docker compose config shows digests, not tags. |
| T311 | Strapi hardening checklist pass | Registration off, CORS locked, body limits set, poweredBy removed, telemetry off. |
| T312 | Confirm CORS allows only the pages.dev origin | Other origins fail the preflight. |
| T313 | Set and verify the short JWT expiry | Token expiry observed in testing. |
| T314 | Security header review on both frontends | CSP, frame and referrer policies verified live. |
| T315 | Threat-model walkthrough against TDD section 16 | Each control marked implemented or accepted-risk. |
| T316 | Write the k6 load test script for the submit endpoint | Script runs a burst scenario locally. |
| T317 | Run the burst test and tune the rate limits | Limits block abuse without blocking normal shoppers. |
| T318 | Commit the operations milestone | Scripts, docs and config committed. |

### S12 — Pilot launch

**Goal:** One store, live QR codes, a rehearsed plan for the first two weeks.

**Budget:** 14 tasks × 10 min ≈ 2.3 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T319 | Generate QR codes per aisle with src tags | Each code resolves to the portal with the right src. |
| T320 | Design the A5 poster with the privacy line | Poster is legible at two metres and mentions no-people photos. |
| T321 | Seed the final categories and feedback categories | Store management signs off the list. |
| T322 | Write the manager onboarding guide | Covers tailnet install, login and the daily triage routine. |
| T323 | Privacy notice legal checkpoint | Applicable data-protection law identified and notice approved. |
| T324 | Write the two-week review template | Metrics, questions and go/no-go criteria listed. |
| T325 | End-to-end rehearsal: phone to dashboard to export | One submission travels the whole path unassisted. |
| T326 | Accessibility audit on a real low-end Android | All four flows usable with TalkBack. |
| T327 | Offline drill: stop the funnel mid-submission | Draft survives and the retry message is accurate. |
| T328 | Reboot drill | Everything returns unattended after a Windows restart. |
| T329 | Final backup and restore drill before launch | Dated drill record stored with the runbook. |
| T330 | Go/no-go checklist | Every M0-M7 acceptance criterion ticked or waived in writing. |
| T331 | Launch and verify the first real submission | QR scan from the shop floor reaches the dashboard. |
| T332 | Schedule the post-pilot migration decision | Calendar entry with the TDD section 5.2 options attached. |

### S13 — Full-spec feedback forms

**Goal:** All four contract-driven forms, shared store location, and the supplied category list are live.

**Budget:** 5 tasks × 10 min ≈ 0.8 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T333 | Add the four-form contract and validation | contracts/submission-rules.json v1.1.0 validates all four types, conditions, shared fields, and limits. |
| T334 | Render the dynamic forms and persist drafts | SubmissionPage renders all contract fields and draft storage uses version 2. |
| T335 | Seed the supplied category list and submission columns | Migrations activate 23 categories and add formType, submittedAt, storeLocation, and fieldValues. |
| T336 | Show structured answers in the manager detail view | SubmissionDrawer shows form metadata and every fieldValues entry. |
| T337 | Deploy and verify the full-spec portal | de881c1a.yvos-feedback.pages.dev serves asset index-BgSSv2A7.js; Playwright submitted all four form types. |

### S14 — OjajaMore launch refinements

**Goal:** Live validation works, no contact details are collected, option choices are compact, and the portal carries OjajaMore branding.

**Budget:** 4 tasks × 10 min ≈ 0.7 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T338 | Stop sending forbidden feedbackCategory | buildSubmissionPayload reads the contract rejection matrix before adding feedbackCategory. |
| T339 | Remove contact and follow-up questions | The shared contract section now only asks for store location; stale drafts are filtered by current fields. |
| T340 | Tighten option spacing and apply OjajaMore branding | Radio/checkbox labels sit close to controls; white and #4B0082 theme, logo, and OjajaMore copy are live. |
| T341 | Deploy and verify the OjajaMore build | 111da786.yvos-feedback.pages.dev serves asset index-CcMKRL9-.js; captured payloads pass backend validation. |

### S15 — Manager polish and category coverage

**Goal:** Radio options readable, Other selectable, manager UI branded, and stored answers shown in plain language.

**Budget:** 5 tasks × 10 min ≈ 0.8 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T342 | Restore radio option padding | Specificity-safe .choice-list .choice padding gives radio options 12px left padding; browser check passes. |
| T343 | Add the Other category | An idempotent migration adds active Other with slug other; public API now returns 24 categories. |
| T344 | Apply OjajaMore branding to the manager | Admin login, sidebar, and Ant Design theme use the logo, white, and #4B0082. |
| T345 | Normalize manager answer display | SubmissionDrawer maps contract labels/options and category UUIDs to readable labels and values. |
| T346 | Deploy and verify manager refinements | 800d54ca.yvos-feedback.pages.dev serves asset index-BKr0c1Dd.js; admin gateway serves the branded bundle. |

### S16 — Mobile fit and rating clarity

**Goal:** Customer pages fit small phones, ratings are readable and cumulative, and obsolete visit fields are gone.

**Budget:** 5 tasks × 10 min ≈ 0.8 h

| ID | Task (≤ 10 min) | Done when |
|---|---|---|
| T347 | Fit all customer pages on small screens | Safe-area padding, zero-min grid children, constrained embeds, and hidden star radios remove horizontal overflow from 320–768px viewports. |
| T348 | Fix star rating emphasis and fill behavior | Choosing star 4 fills stars 1–4; idle stars use a light purple and stars/rating group titles are larger. |
| T349 | Remove duplicate labels and obsolete visit fields | Nested rating legends are hidden, the visit heading is What happened, and checkout type and visit photos are removed from the contract and UI. |
| T350 | Verify the mobile and contract refinements | Contract, typecheck, builds, backend tests, four-form Playwright flow, and Impeccable detector all pass. |
| T351 | Deploy and verify the mobile refinements | 91d8da86.yvos-feedback.pages.dev serves assets index-DAvWzqHN.js and index-CwOBnu-b.css; browser checks pass on the production alias. |

---

## 5. Critical path

`T001–T010` → `S1 spikes` → `T039–T056 contracts` → `T077–T101 data model` → `T102–T139 intake` → `T160–T182 gateway` → `T224–T253 dashboard` → `S11 ops` → `S12 launch`.

Three cross-cutting gates:

- **Gate A (after T029):** tailnet identity headers work and public traffic cannot forge them. Everything about admin security depends on this.
- **Gate B (after T178):** the gateway matrix test is green. Do not build UI against an unverified exposure surface.
- **Gate C (after T294):** a restore drill has actually succeeded. Do not accept real customer submissions before this.

---

## 6. Known risks specific to this configuration

| Risk | Mitigation | Where |
|---|---|---|
| Tailscale Funnel is not intended for high-volume public traffic | Pilot scale only; monitor; migrate to a small VPS later | T178, T316–T317 |
| Funnel URL depends on the tailnet name | Document the URL in the QR generator; a rename is a reprint | T319 |
| Managers must install Tailscale | Free plan, 5-minute onboarding note | T181, T322 |
| No edge WAF | Nginx limits + Turnstile + honeypot + spam state; watch logs weekly | T163–T166, T180, T311 |
| Identity header trust is the whole admin security model | Trust only loopback; verify forging fails in the spike | T028, T170 |
| Free R2 tier or skipped offsite copy | Accept a local-only gap explicitly, or add a second disk | T007, T287 |
| Windows host downtime | Pages keeps the form visible; draft persistence | T206–T207 |

---

## 7. Definition of done for the pilot

- A shopper on mobile data can submit all four types, with images, through a QR code.
- Every submission produces a unique `YVOS-YYYY-NNNNNN` reference.
- A manager can triage, change status, add notes, merge demand and export a CSV.
- Images are re-encoded with no EXIF, served only to authenticated managers.
- A restore drill has succeeded and the timing is recorded.
- The gateway matrix test is green and the uptime monitor is live.
