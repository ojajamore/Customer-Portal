# Spike results

Running log for TDD §22. Each spike is pass/fail with the exact evidence, so a later reader
does not have to re-derive it. Date: 2026-11-15.

Environment: Windows 11 host `mo-lenovo`, Tailscale **1.104.7**, tailnet `tailc2c0a0.ts.net`,
Funnel URL `https://mo-lenovo.tailc2c0a0.ts.net`, Docker 29.5.3 (Linux containers).

---

## Spike 1 — Pages → public API with CORS and Turnstile

**Status: PASS** (T017/T018 closed 2026-11-16)

| Step | Result |
|---|---|
| `tailscale funnel 8099` enables Funnel and HTTPS certs | Pass — prompted in browser, then live |
| Echo server reachable over the public URL | Pass — `POST /spike-probe` returned the echoed JSON in 42 ms |
| CORS preflight from the Pages origin | **Pass** — browser got 204; raw headers: `Access-Control-Allow-Origin: https://yvos-feedback.pages.dev`, `…-Methods: GET, POST, OPTIONS`, `…-Max-Age: 600`, `Vary: Origin` |
| Cross-origin POST from the deployed page | **Pass** — `status: 200`, `origin: https://yvos-feedback.pages.dev` |
| Turnstile widget solves on the Pages hostname | **Pass** — token issued, 537 chars, arrived in the POST body |
| Token verified with `siteverify` | **Pass** — real secret, real browser solve: `success: true`, `hostname: yvos-feedback.pages.dev`, `error-codes: []`, `challenge_ts`, `metadata.interactive: false` |
| Real client IP visible server-side | Pass for public clients — bots arrive with `X-Forwarded-For` set to their public IPs |

### Gotcha worth remembering

The page initially reported `allowOrigin: null` even though the header was present. Browser fetch
only exposes a small safelist of response headers to JavaScript; `Access-Control-Allow-Origin`
is not on it. The echo server now sends
`Access-Control-Expose-Headers: Access-Control-Allow-Origin, Access-Control-Allow-Methods`
so the page can display them. CORS itself was never broken — the successful cross-origin POST
was the proof. The real gateway (T165) should send the same `Expose-Headers` line, otherwise
the portal's diagnostics will mislead whoever debugs it next.

### Caveat: that POST took the tailnet road, not Funnel

The successful solve arrived with `tailscale-user-login: mo.sahmiel@gmail.com` and
`x-forwarded-for: 100.110.164.46` — the testing machine is on the tailnet, so its request went over
WireGuard and never touched Funnel. Turnstile is proven end to end, but the **internet** path for
`POST` is still only proven as far as preflight/GET (T013/T014, phone on mobile data, `identity: null`).

Consequences for the gateway (S6):

- Never trust a client-supplied `X-Forwarded-For`; take the address from the socket or overwrite the
  header, otherwise rate limits key on attacker-chosen values.
- For a tailnet browser Turnstile sees the tailnet address, for an outsider their public IP. Neither
  breaks siteverify (IP is optional), but per-IP limits only mean something on the public path —
  re-test with a phone on mobile data before calling S6 done.
- Verify the token's `action` server-side once the portal sets one; this widget sent `action: ""`.

### Unplanned finding: the URL is scanned within minutes

The echo server, started for this spike, received automated requests to `/server-status`,
`/login.action` and `/about` from at least three unrelated public IPs within the first minutes.
This is normal internet background radiation, but it is a hard confirmation that:

1. Turnstile must be mandatory on the submit route (no exceptions).
2. The gateway must 404 everything except the two public routes.
3. Spike servers must not be left running once evidence is captured.

---

## Spike 2 — Strapi 5 admin panel and proxy/client-IP behaviour

**Status: PASS**

| Step | Result |
|---|---|
| Scaffold non-interactively (TypeScript, no install) | **Pass** — Strapi 5.62.0, `--no-install --no-run --skip-cloud --non-interactive --no-git-init` |
| Production mode from a clean container | **Pass** — `Environment: production`, `Plan: Community`, node 22.23.5, boot **4.5 s** |
| Admin panel served by the compiled build | **Pass** — `GET /admin` → 200, `text/html`, 1686 bytes |
| First admin created and logged in | **Pass** — `POST /admin/register-admin` and `/admin/login` both return a 229-char JWT |
| Nginx 1.27 in front on 8081 | **Pass** — `/_health` → `ok` (200), `GET /admin` → 200 |
| Admin login still works through the proxy | **Pass** — JWT issued via `POST http://127.0.0.1:8081/admin/login` |
| Idle resource cost (probe / db / proxy) | 161 MB / 54 MB / 12 MB — **≈228 MB for the whole stack** |
| Image size | probe **2.58 GB**, postgres:16-alpine 420 MB, nginx:1.27-alpine 74.5 MB |

### Gotcha: the admin build is not in `build/`

In Strapi 5.62 `strapi build` writes the admin bundle to **`dist/build`**, not `build/`. A
multi-stage Dockerfile that does `COPY --from=build /app/build` fails with *"not found"*. The
fix used here is the official single-stage pattern: install, `npm run build`, `npm run start`.
A slimmer two-stage split is still possible later (copy `dist`, `public`, `node_modules`), but
it buys little for one host and costs build-time fiddling — revisit only if image size matters.

### Gotcha: the scaffold still writes a dev `.env`

`--no-install` leaves `node_modules/` empty but `create-strapi-app` still writes a `.env` with
random dev secrets. It is excluded from the image by `.dockerignore`, so the container is driven
purely by compose `environment:` — which is the behaviour the real stack needs.

### Host note

The Docker engine on this host already runs an unrelated **payguard** stack (14 containers,
≈1.5 GB). Total engine memory is 7.48 GiB. Our three containers add ~230 MB, so the budget in
TDD §14 holds with roughly 5.5 GB headroom — but the `.wslconfig` cap in T068 must account for
both stacks, not just ours.

---

## Spike 3 — Tailscale identity headers

**Status: PASS**

| Test | Expected | Observed |
|---|---|---|
| Tailnet client → public Funnel URL carries `Tailscale-User-Login` | header present | **Pass** — `mo.sahmiel@gmail.com` |
| Forged `Tailscale-User-Login: attacker@evil.example` from a tailnet client | original value preserved, forgery ignored | **Pass** — header stayed `mo.sahmiel@gmail.com` |
| Non-tailnet client (real phone, mobile data) → public URL carries no identity header | header absent | **Pass** — `"identity": null` on a phone with Wi-Fi off |
| `X-Forwarded-For` carries the real client IP for public traffic | public IP | **Pass** — bot traffic showed true public IPs |
| `X-Forwarded-Proto` is `https` | `https` | **Pass** |

### Operational note

`tailscale serve --bg --https=8443` and `tailscale funnel --bg 8099` coexist on the same node:
**443 Funnel (public)** and **8443 Serve (tailnet only)** both proxy to the echo server, and
`tailscale serve status` lists both. This is the shape the real deployment needs — public
listener on 443, admin listener on 8443 — and it is confirmed working, not just documented.

| Test | Result |
|---|---|
| Serve on 8443 reachable over the tailnet | **Pass** — `GET /whoami` → 200, `host: …:8443` |
| Serve injects identity headers | **Pass** — `identity: mo.sahmiel@gmail.com` |
| Forged `Tailscale-User-Login` on 8443 | **Pass** — overwritten with the real identity |
| Forged `Tailscale-User-Login` on public 443 | **Pass** — overwritten with the real identity |

Caveat recorded honestly: T026 asked for "another tailnet device"; this run was made from the
host itself (a tailnet node), so it proves injection and forgery rejection but not the identity
of a second device. The architectural conclusion does not depend on it.

### Operational note

Closing the `tailscale funnel 8099` console window does **not** clear the listener; a later
`tailscale funnel --bg` then fails with *"foreground listener already exists for port 443"*.
Fix: `tailscale funnel reset`, then re-run with `--bg`. Recorded for the runbook.

Background mode is now active, so the Funnel survives a console close and a reboot:

```
tailscale funnel --bg 8099
tailscale funnel reset          # only when re-pointing the port
```

### Consequence for the design

On this host, traffic originating from a tailnet device reaches the Funnel URL **with** identity
headers attached. The admin gate therefore cannot rely on "identity header present" as proof that
the request arrived on the admin port. It must rely on **port separation** (8443 only) plus the
path allow-list, which is how the plan already builds it (T170, T167–T168). No design change,
but the reasoning in TDD §3.3 is now backed by measurement rather than assumption.

---

## Spike 4 — Refine custom data provider

**Status: PASS**

Built a 381-line probe (`spikes/refine-probe`) against an in-memory JSON fixture, then drove it
in a real Chromium instance with Playwright. Evidence is automated, not eyeballed:

| Check | Result |
|---|---|
| Unauthenticated visit to `/submissions` redirects to login | **Pass** — lands on `/login?to=%2Fsubmissions` |
| Login stub stores an identity | **Pass** — `localStorage` holds `{email:"manager@spike.local",…}` |
| Fixture list renders | **Pass** — 5 rows, `FB-0003` visible |
| Edit a row (status → Actioned) | **Pass** — row 3 `status` in the data provider becomes `"actioned"` |
| List reflects the edit | **Pass** — `FB-0003 … Dairy actioned low …` |
| TypeScript build | **Pass** — `tsc --noEmit` exits 0 |

381 lines total: data provider 117, auth provider 41, two pages 82, router shell 86, fixture 52.

### Traps found (all cost time, all avoidable next time)

1. **`Pagination` uses `currentPage`, not `current`.** `@refinedev/core` 5.0.12 silently types
   `current` as a missing property; the provider appears to work but always returns page 1.
2. **`DataProvider` methods are generic.** A plain object literal fails with "not assignable to
   `<TData extends BaseRecord…>`". Each method needs its own `<TData, TVariables>` signature and
   `as unknown as TData` casts. This was ~25 minutes of the probe.
3. **`resolveJsonModule` is not set** in the generated tsconfig, so importing the JSON fixture
   fails `tsc` even though Vite runs it fine.
4. **AntD renders a hidden `ant-table-measure-row`** on every table. Any UI test counting
   `tbody tr` gets N+1 and a non-visible first row; select `tbody tr.ant-table-row`.
5. **Vite binds to `::1` only** in this scaffold. `curl http://127.0.0.1:5173` fails while
   `http://localhost:5173` works — a trap for health checks and the real portal's T172 checks.
6. **The scaffold ships React 19.3.1**, and AntD 5 warns *"supports React 16 ~ 18"* on every page.
   Pinning `react@18.3.1` removed the warning with no code change (see AD-10).

### Effort estimate for the real admin app

The probe took roughly an hour of hands-on work (scaffold ~6 min, TypeScript generic friction
~25 min, pages and auth ~15 min, Playwright harness ~10 min). Scaling that to the real thing:

| Piece | Estimate | Why |
|---|---|---|
| Custom data provider against our own Strapi routes | 6–8 h | filter/sort/pagination mapping, error and 403 handling, image upload, status-transition actions |
| Auth provider (Tailscale identity + Manager role) | 2–3 h | `check`/`getIdentity` against the gateway, role gating, logout semantics |
| Screens (dashboard, list, detail, edit, categories, audit log) | 14–18 h | breadth, not difficulty — matches S9's 30 tasks |
| **Total admin app** | **22–29 h** | roughly S9's share of the 55.3 h plan |

Compared with TDD §? — which calls the provider *"a small custom data provider and auth provider
(on the order of a few hundred lines)"* — the assumption holds: 158 lines for provider + auth.
The real cost is screen breadth, not the provider. The plan's S9 (30 tasks) is the right shape;
it should be treated as ~25 h, not a weekend.

---

## Spike 5 — Image pipeline strips EXIF

**Status: PASS** (7 images, including 2 HEIC)

Seven real phone photos — 5 JPEG, 2 HEIC. Pipeline: `sharp().rotate()` → `resize` inside 2000px →
`webp({quality:80})`, metadata dropped by default; HEIC goes through a WASM decoder first (below).

| File | Via | ms | In | Out | Saved | Input shape | Output | EXIF out |
|---|---|---|---|---|---|---|---|---|
| `8B019DA6…jpeg` | sharp | 256 | 1707 KB | 298 KB | 83% | 3664×2062 (o5) | 1126×2000 | **0** |
| `A5304AA5…jpeg` | sharp | 223 | 1401 KB | 120 KB | 91% | 3840×2160 (o6) | 1125×2000 | **0** |
| `IMG_9976.jpeg` | sharp | 444 | 1818 KB | 77 KB | 96% | 4032×3024 (o6) | 1500×2000 | **0** |
| `IMG_9981.jpeg` | sharp | 455 | 1602 KB | 81 KB | 95% | 4032×3024 (o6) | 1500×2000 | **0** |
| `IMG_9991.jpeg` | sharp | 515 | 2860 KB | 168 KB | 94% | 4032×3024 (o6) | 1500×2000 | **0** |
| `old-safe-wall.heic` | wasm | 2426 | 2766 KB | 518 KB | 81% | 3024×4032 | 1500×2000 | **0** |
| `soundboard.heic` | wasm | 1557 | 1192 KB | 177 KB | 85% | 3000×4000 | 1500×2000 | **0** |

**13346 KB → 1439 KB, 89% smaller.** JPEG path 223–515 ms; HEIC path 1.6–2.4 s.

Assertions in `strip.mjs` (exit code 0 = all pass): long edge ≤ 2000, no EXIF block, no GPS
text, no orientation tag, output format `webp`. Verified by re-reading outputs with libvips and
scanning the bytes for `Exif\0\0` and `GPS` — not by trusting the writer.

### Why this matters beyond file size

- **All seven photos carried EXIF**, two of them with orientation 5/6. Without `rotate()` the
  uploaded image would be sideways in the manager's inbox — the most common cheap-upload bug.
  HEIC already bakes rotation into the decoded frame, so it lands upright with orientation 1.
- EXIF also carries **GPS and device model**, which would break D5 (strict anonymity). Stripping
  is not a nice-to-have here; it is part of the anonymity promise.
- Ordering matters: `rotate()` must run in the same pipeline as the encode. If a later refactor
  strips metadata first and rotates afterwards, every portrait photo silently arrives rotated.

### HEIC: decoder missing in sharp, solved with WASM

The risk was real. `sharp` 0.34 / libvips 8.18.7 on Windows can *parse* HEIC metadata but fails on
decode with:

    heif: Error while loading plugin: Support for this compression format has not been built in:
    HEVC (a suitable decoder plugin is libde265) (11.6003)

**Trap:** `sharp(file).metadata()` succeeds on HEIC because it only reads the container. A probe
that tests `metadata()` is not a capability test — the first real decode is `toFile`/`toBuffer`.

Fallback that works: `heic-convert` 2.1.0 → `heic-decode` → `libheif-js` 1.23.5 (WASM) emits a
JPEG buffer, which sharp then rotates/resizes/encodes as usual. Both HEIC samples pass every
assertion. Cost: 5 packages, 29.4 MB installed (mostly the wasm binary), 1.6–2.4 s CPU per image,
ISC + LGPL-3.0 licences (runtime dependency, unmodified — obligations are minimal for self-hosting).

Implications for T227:

- 3 HEIC images ≈ 5–7 s of CPU in one request. Keep the intake timeout ≥ 20 s, or process images
  after the 201 response (the TDD already prefers async) — do not hold the shopper's tap for 7 s.
- Detect by container (`ftypheic` / extension), not by catching sharp errors: HEIC metadata reads fine.
- Keep the JPEG path as-is; route only HEIC/HEIF through the wasm decoder.
