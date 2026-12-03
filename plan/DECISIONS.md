# Decision Log — Your Voice, Our Shelves

Companion to `IMPLEMENTATION_PLAN.md`. Task **T001**. Every decision from TDD §23 plus the
architecture delta forced by "no owned domain, everything free".

**Last updated:** 2026-11-26
**Status key:** `Closed` = build can proceed. `Open` = must close by the stated task, or it blocks launch.

---

## 1. Open decisions (TDD §23)

| ID | Decision | Answer | Status | Must close by |
|---|---|---|---|---|
| D1 | Own a domain on Cloudflare? | **No domain.** Public portal on `*.pages.dev`; API on a Tailscale Funnel `*.ts.net` URL; admin on a tailnet-only `*.ts.net:8443` URL. | **Closed** | — |
| D2 | Windows pilot host or Linux server? | **Windows 11 PC that was provided, via Docker Desktop (Linux containers).** Pilot only; migration path stays open (TDD §5.2). | **Closed** | — |
| D3 | Which data-protection law applies? | **Nigeria Data Protection Act 2023 (Act No. 37), supplemented by the NDPC General Application and Implementation Directive (GAID) 2025.** Regulator: Nigeria Data Protection Commission (NDPC). NDPR 2019 is transitional only. Privacy notice and consent line approved 2026-11-25; law confirmed 2026-11-26 from official NDPC sources. Evidence: `plan/NIGERIA_DATA_PROTECTION_RESEARCH.md`. | **Closed** | — |
| D4 | Retention periods | **Confirmed by store management on 2026-11-25:** submissions 24 months, images 12 months, spam 30 days. | **Closed** | — |
| D5 | Strict anonymity or optional contact field? | **Strict anonymity.** No name, email, phone, device ID or IP in the database. No contact field, no consent-to-contact checkbox. | **Closed** | — |
| D6 | Languages for the customer portal | **English only.** Strings live in one module so i18n can be added later without refactoring. | **Closed** | — |
| D7 | Alert channel for urgent items | **Email via SMTP** to `ALERT_EMAIL_TO`. Chat webhook optional and off by default. Alert body carries reference, type and priority only — never customer free text. | **Closed** | — |
| D8 | Final category, feedback-category and status lists | **Approved by store management on 2026-11-25.** Final list recorded unchanged in `pilot/final-categories.json`. | **Closed** | — |
| D9 | Manager accounts and MFA identity provider | **Tailnet membership is the MFA gate.** Managers are invited to the tailnet (free plan) and must complete their identity provider's MFA to sign in. No separate IdP, no Cloudflare Access. Manager emails are allow-listed in `MANAGER_EMAILS`. | **Closed** | — |
| D10 | Docker Desktop licence status | **Accepted for test-only pilot** by the project owner on 2026-11-25. No commercial reliance; reassess before any commercial or production use. | **Closed (test-only accepted risk)** | — |

---

## 2. Architecture delta ratified (no domain, no spend)

| # | Change from TDD v0.2 | Replacement | Ratified |
|---|---|---|---|
| AD-1 | `feedback.example.com` custom domain on Pages | `https://<project>.pages.dev` | Yes |
| AD-2 | Named Cloudflare Tunnel + `cloudflared` container | Tailscale **Funnel** on 443 → gateway `:8080`; Tailscale runs as a host service, not a container | Yes |
| AD-3 | Cloudflare Access (MFA) on `admin.` | Tailscale **Serve** on 8443 (tailnet-only) + Nginx `Tailscale-User-Login` check trusted only from loopback + Strapi login + `Manager` role | Yes |
| AD-4 | Access JWT validated in Strapi | `Tailscale-User-Login` header + `MANAGER_EMAILS` allow-list, then Strapi JWT and role | Yes |
| AD-5 | Cloudflare WAF + edge rate limiting | Nginx `limit_req` zones, Strapi validation, Turnstile, honeypot, app counters | Yes |
| AD-6 | 4 containers (`postgres`, `strapi`, `gateway`, `cloudflared`) | 3 containers (`postgres`, `strapi`, `gateway`) + Tailscale on the host | Yes |
| AD-7 | Nginx `server_name` vhosts | Two listeners: **8080** public, **8081** admin (path allow-lists per listener) | Yes |
| AD-8 | R2 for encrypted offsite backups | **R2 retained** (S3 API, no domain needed). Optional: second physical disk if R2 is skipped. | Yes |
| AD-9 | Tunnel-health notifications | External uptime monitor on the public categories route + host-down alert | Yes |
| AD-10 | Front-end React version | **Pin React 18.3.1** for the admin and portal. `create refine-app` ships React 19.3.1, but AntD 5 only supports 16–18 and logs a compatibility warning on every page (Spike 4). Pinning fixed it with no code change. | Yes |
| AD-11 | HEIC uploads | **Decode HEIC/HEIF with the `heic-convert` WASM chain** (libheif-js). sharp's prebuilt libvips on Windows has no HEVC decoder and fails with `11.6003` (Spike 5, proven on 2 real files). WASM adds 29.4 MB and 1.6–2.4 s CPU per image but keeps the "no app installed" promise and needs no native build. Reject only if decode exceeds 10 s. | Yes |
| AD-12 | Gateway host ports | Host **127.0.0.1:8090** (public) and **127.0.0.1:8091** (admin), mapped to container 8080/8081. The unrelated `ojaja-ops-app-1` stack already publishes host 8080 (0.0.0.0, up 26h); moving the host side leaves that stack untouched. Container listeners, route allow-lists and Funnel/Serve targets change to 8090/8091 in all instructions. | Yes |

**Accepted losses:** edge WAF and bot rules, Cloudflare Access as a managed MFA gate, vanity hostnames,
edge analytics. All are reversible by buying a domain later; S7's allow-list logic port 1:1 back to
hostname-based routing.

---

## 3. Host baseline (verified 2026-11-15, satisfies T009/T010)

| Item | Observed | Verdict |
|---|---|---|
| Node.js | `v26.13.0` | OK for tooling. **Containers pin `node:22-alpine`, so runtime matches the TDD.** |
| npm | `11.20.0` | OK |
| git | `2.54.0.windows.1` | OK |
| Docker Engine | `29.5.3`, `OSType: linux` | OK — Linux containers confirmed |
| Docker Compose | `v5.1.4` | OK |
| WSL2 | `docker-desktop` distro present | OK |
| Tailscale | **1.104.7 installed and connected** — node `mo-lenovo`, tailnet `tailc2c0a0.ts.net` | OK — T003, T004 closed |
| Public Funnel URL | `https://mo-lenovo.tailc2c0a0.ts.net` (port 443 → 8099 during the spike) | Live |
| Cloudflare account | unknown | Pending **T002** — blocks T005, T006 |
| Git repo initialised | yes, empty history | T039 closed; nothing committed yet |

> Host Node is newer than the TDD's Node 22. That is intentional and harmless: the host only runs
> `vite`/`refine`/`wrangler` CLIs, while Strapi runs inside its pinned container.

---

## 4. Items marked "Verify" (from the TDD) and where they get settled

| Item | Settled by |
|---|---|
| Turnstile works on a `pages.dev` hostname | T006, T017 |
| Tailscale Funnel enabled for this tailnet, 443 public | T004, T012 |
| Funnel is **beta** and bandwidth is capped non-configurably; only ports 443/8443/10000; a port cannot be Serve and Funnel at once | Confirmed 2026-11-15 in Tailscale docs. Our design uses Funnel 443 + Serve 8443, so no conflict. Accepted for pilot volume. |
| Tailscale Serve injects identity headers; Funnel does not | T026, T027 |
| Tailscale free-plan user/device limits cover the manager team | T322 |
| Strapi 5 admin panel login in `NODE_ENV=production` on localhost | T021 |
| Proxy/client-IP handling behind Nginx | T022 |
| Docker Desktop licence terms for this business | T330 |
| R2 free-tier size and lifecycle rules | T007 |

---

## 5. Standing rules (non-negotiable)

1. **Never** `docker compose down -v`. Never Docker Desktop *Reset / Clean / Purge data*. Both delete the two data volumes.
2. No secret in Git. `.env` only, generated by `scripts/new-env.ps1` (T064).
3. The contract file `contracts/submission-rules.json` is the single source of truth for enums and validation.
4. A task is done only when its "Done when" is literally true.
5. Back up before every deploy once real submissions exist (T309).
