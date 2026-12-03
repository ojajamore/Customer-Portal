# Your Voice, Our Shelves: Technical Design Document

**Version:** 0.2 (revised draft)
**Supersedes:** the original technology proposal (v0.1)
**Status:** Ready for the decision and spike phase (Section 22). No code has been written.

---

## 0. How to read this document

**Assumption about "no web hosting."** I've interpreted this as: *we will not rent a web host or VPS to run the websites.* The backend stays on your Windows 11 machine in Docker, and the public-facing websites move onto **Cloudflare's own platform**.

- The **customer portal** becomes a static site on **Cloudflare Pages**. It is always online, even if your PC is off.
- **Cloudflare Tunnel** still carries the API and the management dashboard from your PC to the internet.
- **Cloudflare R2** holds encrypted offsite backups.
- **Cloudflare Access, Turnstile and WAF** protect the system.

If you meant something different, for example removing the local PC entirely, see Appendix C. It changes the design substantially.

**Items marked "Verify"** are details about third-party products that I'm not certain are current (plan limits, option names, and so on). Confirm them in the relevant dashboard or documentation during the spikes in Section 22.

---

## 1. Purpose and scope

### 1.1 Purpose
A mobile-first system where shoppers scan a QR code in store and tell management about:

| Type code | Meaning |
|---|---|
| `missing_product` | A product they want that the store doesn't stock |
| `product_suggestion` | A new product or range idea |
| `product_feedback` | Feedback on a product the store sells |
| `shopping_experience` | Feedback on service, cleanliness, checkout, and so on |

Management reviews submissions, tracks them through a workflow, sees which products are most in demand, and exports reports.

### 1.2 In scope (v1)
- Public customer portal (no accounts, no personal data requested)
- Image attachments (up to 3 per submission)
- Management dashboard (submissions, workflow, notes, demand analysis, reports)
- Duplicate and similar-request detection with manager confirmation
- Backups, monitoring, alerts, retention policy

### 1.3 Out of scope (v1)
- Customer accounts or customer follow-up (see decision D5, Section 23)
- Multi-branch operation (the data model is ready for it; the UI is not)
- Native mobile apps
- Automated merging of duplicates without human confirmation

### 1.4 Terminology
We describe this as a system that **requests no personal data**, not as "anonymous". Free text and photos can still contain names, faces, receipts or staff details, and IP addresses pass through infrastructure logs. See Section 16.

---

## 2. Architecture decisions

| ID | Decision | Rationale | Alternatives rejected |
|---|---|---|---|
| A1 | **Strapi 5 + PostgreSQL** as the single backend | One place for data, auth and business logic; strong schema tooling | Prisma/ZenStack (needs a separate API server anyway); Fastify/NestJS (more control, more to build) |
| A2 | **Customer portal: static Vite + React SPA on Cloudflare Pages** | It's a form plus a category list, so SSR gives nothing. No Node runtime to run or patch, and it stays online if the PC is down | Next.js (extra container, SSR networking pitfalls, no benefit here) |
| A3 | **Management dashboard: Refine (Vite + React SPA) served by the local gateway behind Cloudflare Access** | The dashboard is useless without the local API, so Pages adds no resilience. Same-origin serving keeps the Access cookie and API calls simple | Pages for admin (needs a proxy function to keep Access working across origins) |
| A4 | **Separate API hostname** `api.<domain>` for the public API, with **admin routes only on `admin.<domain>`** | Makes the allow-list trivial and fixes the earlier flaw where admin API routes were reachable from the customer hostname | Same `/api` path on both hosts |
| A5 | **Custom routes for all business operations** (`/api/public/*`, `/api/manage/*`); Strapi's generated CRUD routes are not exposed | Prevents mass assignment; guarantees status history, validation and flat response shapes | Enabling Public `create` on content types |
| A6 | **Images stored on a private volume; processed with `sharp`; not through Strapi's public media library** | EXIF stripping, re-encoding, authenticated access | Strapi Upload plugin with public permissions |
| A7 | **Cloudflare Turnstile mandatory** on submission | A QR-advertised public endpoint with uploads will be abused | Optional CAPTCHA |
| A8 | **Cloudflare R2 for encrypted offsite backups** | Same account, low cost, survives loss of the PC | Backups only on the same PC |
| A9 | **Four containers**: `postgres`, `strapi`, `gateway`, `cloudflared` | Fewer moving parts than the original six | Six containers |
| A10 | **Strapi Users & Permissions** with a `Manager` role, plus Cloudflare Access in front | Lean, with MFA delegated to the Access identity provider | Separate auth server |

---

## 3. System architecture

### 3.1 Overview

```
 Shopper's phone                          Manager's browser
       │                                        │
       ▼                                        ▼
feedback.example.com                     admin.example.com
 Cloudflare Pages (static SPA)           Cloudflare Access  ◄── identity check (MFA via IdP)
       │  (API calls, Turnstile token)          │
       ▼                                        ▼
api.example.com                          admin.example.com
 Cloudflare WAF + rate limiting           Cloudflare Tunnel
       │                                        │
       └──────────────► Cloudflare Tunnel ◄─────┘
                               │
              ┌────────────────┴──────────────── Windows 11 + Docker Desktop
              ▼
        gateway (Nginx)  ── allow-lists routes per hostname
         │          │
         │          └── serves the Refine admin SPA (static files)
         ▼
      strapi ── custom controllers, validation, image pipeline, cron jobs
         │
         ▼
     postgres  + private_uploads volume
                               │
                 nightly encrypted backups ──► Cloudflare R2
```

### 3.2 Hostnames

| Hostname | Served by | Protection |
|---|---|---|
| `feedback.example.com` | Cloudflare Pages (static) | Pages headers/CSP, Turnstile on submit |
| `api.example.com` | Tunnel → gateway → Strapi | WAF rate limit, Nginx allow-list (only `/api/public/*`), Turnstile verification, validation |
| `admin.example.com` | Tunnel → gateway (static SPA + `/api/manage/*`) | **Cloudflare Access** → Nginx allow-list → Access JWT check in Strapi → Strapi login + Manager role |

Strapi's own `/admin` panel is **never routed publicly**. It is reachable only at `http://localhost:1337/admin` on the host machine.

### 3.3 Why the admin API is no longer reachable from the customer side
Earlier, both hostnames proxied `/api/` to Strapi, so anyone could call admin endpoints via the customer hostname, bypassing Cloudflare Access. Now:

1. `api.example.com` forwards only two exact routes. Everything else returns 404 at the gateway.
2. Admin routes exist only on the `admin.` virtual host, which Cloudflare Access fronts.
3. Strapi rejects `/api/manage/*` unless the request arrived on the admin hostname and carries a valid Cloudflare Access JWT.

This is verified by a gateway test matrix (Section 19).

### 3.4 Behaviour when the local host is offline

| Component | PC off or tunnel down |
|---|---|
| Customer portal | **Still loads** (Pages). Submit fails gracefully: the form keeps the draft in the browser and shows "We can't reach the store system right now. Try again shortly." |
| Categories list | Falls back to the last copy cached in the browser, or to a bundled default list |
| Admin dashboard | Unavailable |
| Data | Safe on disk and in the latest R2 backup |

---

## 4. Cloudflare services used

| Service | Role | Notes |
|---|---|---|
| **DNS and proxy** | Domain management, TLS | Domain must be on Cloudflare |
| **Pages** (or Workers Static Assets) | Hosts the customer SPA | Cloudflare has been steering new projects toward Workers Static Assets. **Verify** which is recommended when you set up. Either works for a static SPA. |
| **Tunnel (cloudflared)** | Connects `api.` and `admin.` hostnames to the local gateway | No inbound router ports |
| **Access (Zero Trust)** | Identity gate for `admin.` | The free plan has covered small teams (**Verify** current limit). Use an identity provider that enforces MFA. |
| **Turnstile** | Bot protection on the submit form | Free; verified server-side |
| **WAF, rate limiting, Bot Fight Mode** | Edge protection for `api.` | **Verify** how many rate-limit rules your plan allows |
| **R2** | Encrypted offsite backups | Free tier covered small storage (**Verify**); lifecycle rules handle expiry |
| **Notifications** | Alerts if the tunnel goes down | Pair with an external uptime monitor |
| Workers | Not used in v1 | Reserved for future needs |

If you don't own a domain, the customer portal can run on a free `*.pages.dev` address. A production tunnel hostname still needs a domain on Cloudflare, because Quick Tunnels are temporary and unsuitable.

---

## 5. Hosting and resilience (Windows 11 + Docker Desktop)

Treat the Windows machine as a **pilot host**. It works, but it carries risks that must be actively managed.

### 5.1 Known risks and mitigations

| Risk | Mitigation |
|---|---|
| Docker Desktop starts only after a user signs in | Enable "Start Docker Desktop when you sign in"; configure auto-login (with BitLocker and a physically secured PC); add a Task Scheduler job at logon that runs `docker compose up -d` |
| Windows Update reboots | Set Active Hours; defer feature updates; schedule maintenance reboots |
| Sleep/hibernate | Disable sleep, set the High Performance power plan |
| Power cuts | UPS sized for the PC and router |
| Single internet connection | Accepted for the pilot; customer portal survives on Pages |
| Single disk (WSL2 virtual disk) | Nightly backups with offsite copy (Section 17) |
| Memory pressure | Set limits in `%UserProfile%\.wslconfig` and per-container `mem_limit` |
| Docker Desktop licensing | A paid subscription is required for organisations above certain size or revenue thresholds (**Verify** current terms for your business) |
| "Troubleshoot → Reset/Clean/Purge data" in Docker Desktop | Destroys volumes. Document it as forbidden; rely on tested backups. |

### 5.2 Migration path
Because the frontends and edge services are on Cloudflare, moving the backend later is straightforward: copy the project, restore the backups, and run `docker compose up -d` on a small Linux server. Pages, Access, Turnstile, WAF and DNS stay unchanged, and the tunnel token moves with the stack. For a permanent in-store QR code, plan this move once the pilot has proven the concept.

### 5.3 `.wslconfig` starting point
```ini
[wsl2]
memory=4GB
processors=2
swap=2GB
```

---

## 6. Repository structure

```
your-voice-our-shelves/
├── docker-compose.yml
├── docker-compose.override.yml      # local-only overrides (not for production)
├── .env                             # never committed
├── .env.example
├── .gitignore
├── .dockerignore
│
├── contracts/
│   └── submission-rules.json        # enums, validation matrix, status transitions
│                                    # (read by backend validation and both frontends)
├── backend/                         # Strapi 5
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── config/
│   ├── database/migrations/
│   └── src/
│       ├── api/                     # content types, custom controllers/services/routes
│       ├── middlewares/             # access-jwt, turnstile, rate-limit helpers
│       ├── extensions/
│       └── index.ts                 # bootstrap: extensions, seed, document middleware
│
├── customer/                        # Vite + React + TypeScript → Cloudflare Pages
│   ├── public/_headers              # CSP and security headers
│   └── src/
│
├── admin/                           # Vite + React + Refine (built into the gateway image)
│   └── src/ (pages, components, providers, App.tsx)
│
├── gateway/
│   ├── Dockerfile                   # builds admin SPA, then Nginx
│   ├── templates/default.conf.template
│   └── snippets/ (proxy.conf, security-headers.conf)
│
├── scripts/
│   ├── backup.ps1
│   ├── restore.ps1
│   ├── smoke-test.ps1
│   └── gateway-matrix-test.ps1
│
└── backups/                         # git-ignored; local copies before offsite sync
```

`contracts/submission-rules.json` is the single source of truth for enums and the validation matrix, so the backend and both frontends cannot drift apart.

---

## 7. Docker deployment

### 7.1 Containers

| Container | Image | Responsibility | Published ports |
|---|---|---|---|
| `postgres` | `postgres:16-alpine` (pin exact version after testing) | Database | none |
| `strapi` | custom build | API, business logic, jobs | `127.0.0.1:1337` (local admin only) |
| `gateway` | custom build on `nginx:1.27-alpine` | Route allow-lists, rate limits, serves admin SPA | `127.0.0.1:8080` |
| `cloudflared` | `cloudflare/cloudflared` (pinned) | Tunnel to Cloudflare | none |

### 7.2 `docker-compose.yml`

```yaml
name: your-voice-our-shelves

x-logging: &default-logging
  driver: json-file
  options:
    max-size: "10m"
    max-file: "5"

services:

  postgres:
    image: postgres:16-alpine
    container_name: yvos-postgres
    restart: unless-stopped
    environment:
      POSTGRES_DB: ${POSTGRES_DB:-voice_shelves}
      POSTGRES_USER: ${POSTGRES_USER:-voice_shelves}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \"$$POSTGRES_USER\" -d \"$$POSTGRES_DB\""]
      interval: 10s
      timeout: 5s
      retries: 10
    mem_limit: 1g
    logging: *default-logging
    networks: [app-network]

  strapi:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: yvos-strapi
    restart: unless-stopped
    environment:
      NODE_ENV: production
      HOST: 0.0.0.0
      PORT: 1337

      DATABASE_CLIENT: postgres
      DATABASE_HOST: postgres
      DATABASE_PORT: 5432
      DATABASE_NAME: ${POSTGRES_DB:-voice_shelves}
      DATABASE_USERNAME: ${POSTGRES_USER:-voice_shelves}
      DATABASE_PASSWORD: ${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD}

      APP_KEYS: ${STRAPI_APP_KEYS:?Set STRAPI_APP_KEYS}
      API_TOKEN_SALT: ${STRAPI_API_TOKEN_SALT:?Set STRAPI_API_TOKEN_SALT}
      ADMIN_JWT_SECRET: ${STRAPI_ADMIN_JWT_SECRET:?Set STRAPI_ADMIN_JWT_SECRET}
      TRANSFER_TOKEN_SALT: ${STRAPI_TRANSFER_TOKEN_SALT:?Set STRAPI_TRANSFER_TOKEN_SALT}
      JWT_SECRET: ${STRAPI_JWT_SECRET:?Set STRAPI_JWT_SECRET}
      ENCRYPTION_KEY: ${STRAPI_ENCRYPTION_KEY:?Set STRAPI_ENCRYPTION_KEY}

      PRIVATE_UPLOAD_DIR: /opt/app/private-uploads
      CORS_ORIGINS: https://feedback.${PUBLIC_DOMAIN:?Set PUBLIC_DOMAIN}
      ADMIN_HOSTNAME: admin.${PUBLIC_DOMAIN}

      TURNSTILE_SECRET_KEY: ${TURNSTILE_SECRET_KEY:?Set TURNSTILE_SECRET_KEY}
      ACCESS_TEAM_DOMAIN: ${ACCESS_TEAM_DOMAIN:?Set ACCESS_TEAM_DOMAIN}
      ACCESS_AUD: ${ACCESS_AUD:?Set ACCESS_AUD}
      ACCESS_JWT_REQUIRED: ${ACCESS_JWT_REQUIRED:-true}

      SMTP_HOST: ${SMTP_HOST:-}
      SMTP_PORT: ${SMTP_PORT:-587}
      SMTP_USER: ${SMTP_USER:-}
      SMTP_PASSWORD: ${SMTP_PASSWORD:-}
      ALERT_EMAIL_TO: ${ALERT_EMAIL_TO:-}
    volumes:
      - private_uploads:/opt/app/private-uploads
    ports:
      - "127.0.0.1:1337:1337"        # local Strapi admin only; never tunnelled
    depends_on:
      postgres:
        condition: service_healthy
    healthcheck:
      test:
        - CMD-SHELL
        - >-
          node -e "require('http').get('http://127.0.0.1:1337/_health',
          r=>process.exit(r.statusCode<400?0:1)).on('error',()=>process.exit(1))"
      interval: 30s
      timeout: 10s
      retries: 5
      start_period: 60s
    mem_limit: 1536m
    logging: *default-logging
    networks: [app-network]

  gateway:
    build:
      context: .
      dockerfile: gateway/Dockerfile
    container_name: yvos-gateway
    restart: unless-stopped
    environment:
      PUBLIC_DOMAIN: ${PUBLIC_DOMAIN:?Set PUBLIC_DOMAIN}
      NGINX_ENVSUBST_FILTER: ^PUBLIC_
    ports:
      - "127.0.0.1:8080:8080"        # local testing only
    healthcheck:
      test: ["CMD-SHELL", "wget -q --spider http://127.0.0.1:8080/healthz || exit 1"]
      interval: 30s
      timeout: 5s
      retries: 3
    mem_limit: 256m
    logging: *default-logging
    networks: [app-network]

  cloudflared:
    image: cloudflare/cloudflared:${CLOUDFLARED_VERSION:?Pin a tested cloudflared version}
    container_name: yvos-tunnel
    restart: unless-stopped
    command: tunnel --no-autoupdate run
    environment:
      TUNNEL_TOKEN: ${CLOUDFLARE_TUNNEL_TOKEN:?Set CLOUDFLARE_TUNNEL_TOKEN}
    depends_on:
      gateway:
        condition: service_healthy
    logging: *default-logging
    networks: [app-network]

volumes:
  postgres_data:
    name: yvos_postgres_data
  private_uploads:
    name: yvos_private_uploads

networks:
  app-network:
    name: yvos_network
    driver: bridge
    ipam:
      config:
        - subnet: 172.30.0.0/24      # fixed so the gateway can trust only this subnet for real-IP headers
```

**Notes**
- The tunnel token is passed as the `TUNNEL_TOKEN` environment variable, not a command-line argument, so it doesn't appear in process listings.
- `docker-compose.override.yml` (local only) sets `ACCESS_JWT_REQUIRED=false` for testing without Cloudflare Access. It must never be used in production.
- Pin all image tags (ideally digests) once a combination has been tested.
- **Never run `docker compose down -v`.** It deletes both data volumes.

### 7.3 Strapi `backend/Dockerfile` (multi-stage, non-root)

```dockerfile
FROM node:22-alpine AS build
RUN apk add --no-cache build-base gcc autoconf automake zlib-dev libpng-dev vips-dev git python3
WORKDIR /opt/app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
RUN apk add --no-cache vips
WORKDIR /opt/app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /opt/app ./
# Pre-create the upload dir with correct ownership so the named volume inherits it
RUN mkdir -p /opt/app/private-uploads /opt/app/.tmp \
 && chown -R node:node /opt/app/private-uploads /opt/app/.tmp
USER node
EXPOSE 1337
CMD ["npm", "run", "start"]
```

`backend/.dockerignore` must exclude `.env`, `node_modules`, `.tmp`, `.cache`, `build`, `public/uploads`, `private-uploads`.

### 7.4 Gateway `gateway/Dockerfile`

```dockerfile
FROM node:22-alpine AS admin-build
WORKDIR /app
COPY admin/package*.json ./
RUN npm ci
COPY admin/ ./
RUN npm run build

FROM nginx:1.27-alpine
COPY gateway/templates/ /etc/nginx/templates/
COPY gateway/snippets/  /etc/nginx/snippets/
COPY --from=admin-build /app/dist /usr/share/nginx/html
```

The official Nginx image substitutes `${PUBLIC_DOMAIN}` into `templates/*.template` at start-up, so you don't hand-edit domain names.

---

## 8. Gateway configuration

### 8.1 `gateway/snippets/proxy.conf`
```nginx
proxy_http_version 1.1;
proxy_set_header Connection "";
proxy_set_header Host              $host;
proxy_set_header X-Real-IP         $remote_addr;
proxy_set_header X-Forwarded-For   $remote_addr;     # already the real client IP (see real_ip below)
proxy_set_header X-Forwarded-Host  $host;
proxy_set_header X-Forwarded-Proto $fwd_proto;
proxy_connect_timeout 5s;
proxy_read_timeout    60s;
proxy_send_timeout    60s;
```

### 8.2 `gateway/snippets/security-headers.conf`
```nginx
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "no-referrer" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header Content-Security-Policy "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" always;
```
Nginx's `add_header` is not inherited into a `location` that defines its own `add_header`. Include this snippet in every location that sets headers.

### 8.3 `gateway/templates/default.conf.template`

```nginx
resolver 127.0.0.11 valid=10s ipv6=off;     # Docker DNS, so recreated containers are picked up
server_tokens off;

# Trust CF-Connecting-IP only from the tunnel's Docker subnet
set_real_ip_from 172.30.0.0/24;
real_ip_header   CF-Connecting-IP;

map $http_x_forwarded_proto $fwd_proto {
    default $http_x_forwarded_proto;
    ""      $scheme;
}

limit_req_zone $binary_remote_addr zone=submit:10m rate=10r/m;
limit_req_zone $binary_remote_addr zone=login:10m  rate=10r/m;
limit_req_zone $binary_remote_addr zone=manage:10m rate=20r/s;
limit_req_status 429;

# Log format with no client IP (privacy)
log_format anon '$time_iso8601 $request_method $uri $status $request_time';

# Unknown hostnames get nothing
server {
    listen 8080 default_server;
    server_name _;
    location = /healthz { access_log off; return 200 "ok\n"; }
    location /          { return 444; }
}

# ─────────────── PUBLIC API: api.<domain> ───────────────
server {
    listen 8080;
    server_name api.${PUBLIC_DOMAIN} api.localhost;
    access_log /dev/stdout anon;

    set $strapi http://strapi:1337;
    client_max_body_size 12m;

    location = /api/public/submissions {
        limit_except POST OPTIONS { deny all; }
        limit_req zone=submit burst=10 nodelay;
        include /etc/nginx/snippets/proxy.conf;
        proxy_pass $strapi;
    }

    location = /api/public/categories {
        limit_except GET OPTIONS { deny all; }
        limit_req zone=manage burst=40 nodelay;
        include /etc/nginx/snippets/proxy.conf;
        proxy_pass $strapi;
    }

    location / { return 404; }      # everything else, including all admin routes
}

# ─────────────── MANAGEMENT: admin.<domain> ───────────────
server {
    listen 8080;
    server_name admin.${PUBLIC_DOMAIN} admin.localhost;
    access_log /dev/stdout anon;

    set $strapi http://strapi:1337;
    root /usr/share/nginx/html;

    location = /api/auth/local {
        limit_except POST { deny all; }
        limit_req zone=login burst=5 nodelay;
        client_max_body_size 4k;
        include /etc/nginx/snippets/proxy.conf;
        proxy_pass $strapi;
    }

    location = /api/users/me {
        limit_except GET { deny all; }
        include /etc/nginx/snippets/proxy.conf;
        proxy_pass $strapi;
    }

    location /api/manage/ {
        limit_req zone=manage burst=60 nodelay;
        client_max_body_size 1m;
        include /etc/nginx/snippets/proxy.conf;
        proxy_pass $strapi;
    }

    location /api/ { return 404; }  # blocks register, forgot-password, upload, etc.

    location /assets/ {
        include /etc/nginx/snippets/security-headers.conf;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        try_files $uri =404;
    }

    location / {
        include /etc/nginx/snippets/security-headers.conf;
        add_header Cache-Control "no-store" always;
        try_files $uri /index.html;
    }
}
```

**Local test hostnames:** `api.localhost:8080` and `admin.localhost:8080`. Modern browsers resolve `*.localhost` to the loopback address.

**Security properties**
- No route reaches Strapi's `/admin`.
- `api.` serves exactly two routes.
- `admin.` exposes only login, "me", the manage routes and static files.
- Real client IPs are trusted only from the tunnel subnet, so direct callers can't spoof them for rate limiting.
- Access logs for the public API contain no IP addresses.
- The rate limits are starting values. Shared store Wi-Fi or mobile carrier NAT can put many shoppers behind one IP, so tune with real data.

---

## 9. Environment configuration

### 9.1 `.env.example`
```bash
PUBLIC_DOMAIN=example.com

POSTGRES_DB=voice_shelves
POSTGRES_USER=voice_shelves
POSTGRES_PASSWORD=REPLACE_WITH_RANDOM_SECRET

STRAPI_APP_KEYS=KEY_ONE,KEY_TWO,KEY_THREE,KEY_FOUR
STRAPI_API_TOKEN_SALT=REPLACE_WITH_RANDOM_SECRET
STRAPI_ADMIN_JWT_SECRET=REPLACE_WITH_RANDOM_SECRET
STRAPI_TRANSFER_TOKEN_SALT=REPLACE_WITH_RANDOM_SECRET
STRAPI_JWT_SECRET=REPLACE_WITH_RANDOM_SECRET
STRAPI_ENCRYPTION_KEY=REPLACE_WITH_RANDOM_SECRET

TURNSTILE_SECRET_KEY=REPLACE_WITH_TURNSTILE_SECRET        # server-side only
ACCESS_TEAM_DOMAIN=yourteam.cloudflareaccess.com
ACCESS_AUD=REPLACE_WITH_ACCESS_APPLICATION_AUD_TAG
ACCESS_JWT_REQUIRED=true

CLOUDFLARE_TUNNEL_TOKEN=REPLACE_WITH_TUNNEL_TOKEN
CLOUDFLARED_VERSION=REPLACE_WITH_PINNED_VERSION

SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
ALERT_EMAIL_TO=

RETENTION_SUBMISSION_MONTHS=24
RETENTION_IMAGE_MONTHS=12
RETENTION_SPAM_DAYS=30
```

### 9.2 Generating secrets (PowerShell)
```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
[Convert]::ToBase64String($bytes)
```
Run it once per secret, and four times for `STRAPI_APP_KEYS`. Never reuse secrets or commit `.env`.

### 9.3 Customer portal build variables
Public values, set in Cloudflare Pages (not in `.env`):
```
VITE_API_BASE=https://api.example.com
VITE_TURNSTILE_SITE_KEY=<public site key>
```
The Turnstile **secret** key never leaves the server.

---

## 10. Cloudflare setup guide

Do these in order. Each step has a verification.

### Step 1: Domain
Add your domain to Cloudflare and move its nameservers. *Verify:* the dashboard shows the domain as Active.

### Step 2: Customer portal on Pages
1. Workers & Pages → create a Pages project (or Workers Static Assets, whichever is current).
2. Deploy using Git integration or direct upload from your PC (`npx wrangler pages deploy dist`).
3. Set the build variables from Section 9.3.
4. Add custom domain `feedback.example.com`.

*Verify:* the site loads from `https://feedback.example.com`.

### Step 3: Tunnel
1. Zero Trust → Networks → Tunnels → Create tunnel, using the Docker connector.
2. Copy the token into `.env` as `CLOUDFLARE_TUNNEL_TOKEN`.
3. Add two public hostnames, both pointing to service `http://gateway:8080`:
   - `api.example.com`
   - `admin.example.com`

*Verify:* after `docker compose up -d`, the tunnel shows as Healthy.

### Step 4: Access for the admin hostname
1. Zero Trust → Access → Applications → Self-hosted, domain `admin.example.com` (the whole hostname).
2. Policy: Allow only named manager emails or an identity-provider group.
3. Use an identity provider that enforces MFA (Google, Microsoft, and so on). Email one-time PIN alone is a weaker option.
4. Set a sensible session duration (8–24 hours).
5. Copy the Application Audience (AUD) tag into `.env` as `ACCESS_AUD`, and your team domain as `ACCESS_TEAM_DOMAIN`.

*Verify:* an incognito browser to `https://admin.example.com` is redirected to the Access login.

### Step 5: Turnstile
1. Create a Turnstile widget for `feedback.example.com`.
2. Put the site key in the Pages variables and the secret in `.env`.

### Step 6: WAF and rate limiting for `api.example.com`
- Rate-limiting rule: `POST /api/public/submissions`, limit per IP (for example 5 per minute, subject to plan options).
- Custom WAF rule: block requests to `api.example.com` whose path does not start with `/api/public/` (defence in depth on top of Nginx).
- Enable Bot Fight Mode.
- Optional cache rule: cache `GET /api/public/categories` at the edge for about 5 minutes.

### Step 7: R2 backup bucket
Create a **private** bucket (for example `yvos-backups`), create an API token scoped to that bucket, and add a lifecycle rule to expire objects after your retention period. Configure `rclone` with an encrypted (`crypt`) remote on top of R2 so backups are encrypted before leaving your PC.

### Step 8: Alerts
Zero Trust/Notifications: enable Tunnel health alerts to your email. Add an external uptime monitor on `https://api.example.com/api/public/categories` and on the customer site.

### Step 9: First start
```powershell
docker compose config
docker compose up -d --build
docker compose ps
docker compose logs -f
```

Local addresses:
- Customer dev: run `npm run dev` in `customer/`, which calls `http://api.localhost:8080`.
- Admin: `http://admin.localhost:8080`.
- Strapi admin (host-only): `http://localhost:1337/admin`.

---

## 11. Data model

All content types have **Draft & Publish disabled**.

### 11.1 Entities

| Entity | Key fields |
|---|---|
| **Branch** | `name`, `code` (unique), `active`. Seed one branch now. |
| **ProductCategory** | `name`, `slug` (unique), `active`, `sortOrder`. Disable, never delete. |
| **Submission** | `reference` (unique, server-generated), `clientRequestId` (unique, idempotency), `type`, `productName`, `brand`, `category`→ProductCategory, `description`, `purchaseFrequency`, `rating` (1–5), `feedbackCategory`, `comments`, `status`, `priority`, `branch`→Branch, `demandGroup`→ProductDemandGroup (manager-controlled), `isSpam`, `source` (allow-listed QR source tag), `normalizedName` (derived), `matchProcessedAt`, timestamps. **No IP, no user agent.** |
| **SubmissionImage** | `submission`→Submission, `storagePath`, `mimeType` (always re-encoded type), `sizeBytes`, `width`, `height`, `sha256`, `removedAt`. |
| **ProductDemandGroup** | `canonicalName`, `normalizedName`, `brand`, `category`, `status`, `notes`. Count is computed. |
| **MatchSuggestion** | `submission`, `demandGroup`, `score`, `status` (`suggested`/`confirmed`/`rejected`), `reviewedBy`, `reviewedAt`. |
| **ManagementNote** | `submission`, `author`→User, `body`, timestamp. |
| **StatusHistory** | `submission`, `fromStatus`, `toStatus`, `changedBy`, `reason`, timestamp. |
| **AuditLog** | `actor`, `action`, `entityType`, `entityId`, `summary`, timestamp. Covers priority changes, image removals, merges, category edits. |
| **ReferenceCounter** | `year`, `lastValue`. Used inside a transaction to issue references. |

### 11.2 Enumerations (proposed; confirm with the business)

| Enum | Values |
|---|---|
| `type` | `missing_product`, `product_suggestion`, `product_feedback`, `shopping_experience` |
| `status` | `new`, `under_review`, `planned`, `resolved`, `declined` |
| `priority` | `low`, `normal` (default), `high`, `urgent` |
| `purchaseFrequency` | `weekly`, `monthly`, `occasionally`, `first_time` |
| `feedbackCategory` | `quality`, `price`, `availability`, `freshness_expiry`, `packaging`, `food_safety`, `staff_service`, `cleanliness`, `checkout`, `store_layout`, `other` |

### 11.3 Field validation matrix (R = required, O = optional, – = rejected)

| Field | missing_product | product_suggestion | product_feedback | shopping_experience |
|---|---|---|---|---|
| productName | R | R | R | – |
| brand | O | O | O | – |
| category | R | R | R | O |
| description | O | R | – | – |
| purchaseFrequency | O | O | O | – |
| rating | – | – | R | R |
| feedbackCategory | – | – | R | R |
| comments | O | O | O | R |
| images (max 3) | O | O | O | O |

The server rejects forbidden fields instead of ignoring them. Length limits apply (for example productName ≤ 120, comments ≤ 2000 characters). The matrix lives in `contracts/submission-rules.json`.

### 11.4 Status workflow

```
new ──► under_review ──► planned ──► resolved
 │           │   ▲           │
 │           │   └───────────┘ (reopen)
 │           ├──► declined ──► under_review (reopen)
 │           └──► resolved ──► under_review (reopen)
 └──► (spam flag, hidden from reports)
```

- Only transitions in the contracts file are allowed.
- Every transition writes a `StatusHistory` row. This is enforced by a **Strapi Document Service middleware**, so it applies on every code path, including edits in the local Strapi admin panel.

### 11.5 Priority rules
- Default is `normal`.
- A `product_feedback` or `shopping_experience` with `feedbackCategory = food_safety` is auto-set to `urgent` and triggers an alert (Section 18.3).
- Managers can change priority; the change is audit-logged.

### 11.6 Reference numbers
Format: `YVOS-<year>-<6 digits>`, for example `YVOS-2026-000001`. They are issued inside the submission transaction by atomically incrementing the `ReferenceCounter` row for that year, never by `max(id)+1`. References identify submissions for staff. They are **not** secrets, and there is no public lookup endpoint.

### 11.7 Indexes
`Submission`: `status`, `type`, `priority`, `createdAt`, `category`, `branch`, `demandGroup`, `isSpam`, `matchProcessedAt`, and a trigram index on `normalizedName`. `MatchSuggestion`: `(status)`, `(submission)`. `StatusHistory`: `(submission, createdAt)`.

### 11.8 Schema change safety
Strapi syncs the database schema from content-type files at start-up. Renaming or removing a field can drop its column and data. **Take a database backup before every deploy** and use migrations (`backend/database/migrations`) for data changes.

---

## 12. API specification

### 12.1 Conventions
- Our custom endpoints return flat JSON (not Strapi's default envelope) and use `documentId` identifiers.
- Errors: `{ "error": { "code": "...", "message": "...", "details": [...] } }`.
- Strapi's auto-generated content API routes are **not exposed** (route configs are disabled, nothing is granted in Public permissions, and the gateway blocks them anyway).

### 12.2 Public API (`api.<domain>`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/public/categories` | Active categories (`id`, `name`, `slug`), `Cache-Control: public, max-age=300` |
| `POST` | `/api/public/submissions` | Create a submission with optional images, atomically |

**`POST /api/public/submissions`**: `multipart/form-data`

| Part | Content |
|---|---|
| `data` | JSON string of submission fields, including `clientRequestId` (UUID), `type`, and the fields allowed for that type |
| `images` | 0–3 files (client already resized) |
| `turnstileToken` | Turnstile response token |
| `website` | Honeypot field. Must be empty. If filled, return a fake `201` and discard. |

**Server steps, in order:**
1. Enforce size limits and field whitelist.
2. Verify Turnstile with Cloudflare's siteverify endpoint (include the real client IP). **Fail closed** on error.
3. Validate `data` against the type's matrix (reject unknown or forbidden fields).
4. If `clientRequestId` already exists, return the original result (idempotent retry).
5. Process images (Section 13) **before** writing anything.
6. In one transaction: issue the reference, create the Submission, insert StatusHistory (`null → new`), create SubmissionImage rows, and write the files.
7. Return `201 { reference, createdAt }`.
8. Enqueue alerts and duplicate matching asynchronously.

The client **never** supplies `status`, `priority`, `reference`, `branch`, `demandGroup` or `isSpam`. The server sets them.

| Code | Meaning |
|---|---|
| 201 | Created |
| 400 | Validation failure |
| 403 | Turnstile failed |
| 413 | Payload too large |
| 415 | Unsupported or invalid image |
| 429 | Rate limited |
| 503 | Backend unavailable (client shows retry guidance) |

### 12.3 Management API (`admin.<domain>`)

All routes require: Cloudflare Access (edge) → valid Access JWT (Strapi middleware) → Strapi JWT → `Manager` role.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/local` | Login (Strapi Users & Permissions) |
| `GET` | `/api/users/me` | Current user |
| `GET` | `/api/manage/submissions` | List: filters `type`, `status`, `priority`, `category`, `branch`, `dateFrom/dateTo`, `q`, `hasImages`, `isSpam`; `page`, `pageSize`, `sort` |
| `GET` | `/api/manage/submissions/:documentId` | Detail with images, notes, history, match suggestions |
| `PATCH` | `/api/manage/submissions/:documentId` | Manager-editable fields only (`priority`, `category`, `isSpam`, `demandGroup`) |
| `POST` | `/api/manage/submissions/:documentId/status` | Body `{ toStatus, reason? }`, validated against allowed transitions |
| `GET` / `POST` | `/api/manage/submissions/:documentId/notes` | List and add internal notes |
| `GET` | `/api/manage/images/:imageId/file` | Stream the image (blob fetch with JWT) |
| `DELETE` | `/api/manage/images/:imageId` | Remove an image for privacy reasons (audit-logged) |
| `GET` / `POST` / `PATCH` | `/api/manage/demand-groups` | List, create, edit demand groups |
| `POST` | `/api/manage/demand-groups/:id/merge` | Merge groups |
| `GET` | `/api/manage/demand-groups/:id/submissions` | List submissions in a group for splitting |
| `POST` | `/api/manage/demand-groups/:id/split` | Move selected submissions into a new group |
| `GET` | `/api/manage/match-suggestions?status=suggested` | Review queue |
| `POST` | `/api/manage/match-suggestions/:id/confirm` · `/reject` | Resolve a suggestion |
| `GET` / `POST` / `PATCH` | `/api/manage/categories` | Category admin (disable, not delete) |
| `GET` | `/api/manage/analytics/overview` · `/products` · `/feedback` | Dashboard metrics |
| `GET` | `/api/manage/reports/export?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD` | CSV export (sanitised, Section 12.5) |
| `GET` | `/api/manage/audit-log` | Audit viewer |

### 12.4 Permission matrix

| Operation | Anonymous | Manager | Strapi super-admin (local only) |
|---|---|---|---|
| Create submission (custom route) | ✔ | – | – |
| List categories | ✔ | ✔ | ✔ |
| Read submissions, notes, images | ✘ | ✔ | ✔ |
| Change status/priority | ✘ | ✔ via custom routes | break-glass only (history still written by middleware) |
| Delete submissions | ✘ | ✘ | retention job and break-glass |
| Manage categories, groups | ✘ | ✔ | ✔ |
| Reports/analytics | ✘ | ✔ | ✔ |
| Manage manager accounts | ✘ | ✘ | ✔ |

### 12.5 Export safety
Any exported cell starting with `=`, `+`, `-`, `@`, tab or carriage return is prefixed with `'` to prevent spreadsheet formula injection. Exports are row-limited and audit-logged.

---

## 13. Image handling pipeline

| Concern | Requirement |
|---|---|
| Client | Resize and compress in the browser before upload (about 1600 px longest edge, JPEG/WebP quality ~0.8). Phone photos routinely exceed 5 MB, so this avoids constant failures. |
| Limits | Max 3 images per submission, max 5 MB per file *received*, max 12 MB per request. Configure Strapi's body/formidable limits explicitly; Nginx's limit alone is not enough. |
| Type detection | Check actual file content (magic bytes, for example with `file-type`), not the extension or client MIME. Allow JPEG, PNG, WebP only. Reject SVG, GIF, animated and multi-frame files. |
| Re-encode | Decode and re-encode every image with `sharp`: apply orientation, then discard all metadata. This **removes EXIF/GPS**. Set an input pixel limit to defeat decompression bombs. Output WebP or JPEG. |
| Storage | `private-uploads/YYYY/MM/<uuid>.<ext>` on the private volume. Random names; original names are discarded. Never inside Strapi's `public/` folder. |
| Atomicity | Images are processed and written within the same request as the submission. On failure, nothing is committed and files are cleaned up. No separate "attach later" endpoint exists. |
| Serving | Only via `GET /api/manage/images/:id/file` for authenticated Managers. The dashboard fetches with the JWT and displays the blob. Response headers: `Content-Type` from the stored value, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`. |
| Quotas | Daily total upload cap, and an alert at 70% of a configured disk budget. |
| Removal | Managers can delete an image (for example if a face or receipt appears); the action is audit-logged and the file is deleted. |
| Future | Optionally move storage to R2 behind the same service interface. |

---

## 14. Duplicate and similar-request detection

**Principle:** the system suggests; a manager confirms. Nothing is merged automatically.

### 14.1 Process (asynchronous)
A Strapi cron job runs every few minutes on submissions of type `missing_product` and `product_suggestion` where `matchProcessedAt` is null:

1. **Normalise** `productName` and `brand`: lowercase, remove accents (`unaccent`), strip punctuation, collapse whitespace, optionally remove size and unit tokens.
2. **Compare** against existing `ProductDemandGroup.normalizedName` using PostgreSQL `pg_trgm` `similarity()`. The extensions are enabled in a migration: `CREATE EXTENSION IF NOT EXISTS pg_trgm; CREATE EXTENSION IF NOT EXISTS unaccent;`.
3. **Score**: base trigram similarity, with a boost for the same brand and a boost for the same category. Suggest groups above a starting threshold of about 0.5 (to be tuned).
4. Create up to three `MatchSuggestion` rows (status `suggested`).
5. Set `matchProcessedAt`.

### 14.2 Manager workflow
- **Product demand** page shows pending suggestions with scores and the compared text side by side.
- Actions: **Confirm** (adds the submission to the group), **Reject**, or **Create new group**.
- Demand ranking counts confirmed submissions per group, with weekly trend.

### 14.3 Caveat to design for
"Milo cereal", "Milo chocolate drink" and "Milo powder" share a brand but are different products. Matching on **brand + normalised product name + category** (not free-form description), showing scores, and requiring human confirmation is how the system handles this correctly.

---

## 15. Frontends

### 15.1 Customer portal (`customer/`)
**Stack:** Vite, React, TypeScript, react-hook-form with validation driven by `contracts/submission-rules.json`.

**Requirements**
- Mobile-first, fast on weak in-store connectivity, small bundle, no heavy UI framework.
- Landing page with four clear choices, then a short form per type (fields per the matrix).
- Category list from `/api/public/categories`, cached in `localStorage`, with a bundled fallback.
- Image picker with client-side resize and compress, thumbnails, remove button, and a clear note that **photos should not include people or personal documents**.
- Turnstile widget. The token expires after about 5 minutes, so re-challenge on retry.
- Honeypot field, hidden from users and assistive technology.
- Generate `clientRequestId` once per form; reuse on retry.
- Draft kept in browser storage if the API is unreachable; clear retry message.
- Confirmation screen showing the reference number.
- Privacy notice link and short consent line on the form.
- Accessibility to WCAG 2.2 AA (labels, contrast, focus order, error messaging). Plan multi-language support if needed (decision D6).
- QR links may carry tags such as `?src=poster`. The `src` value is validated against an allow-list server-side.

**`customer/public/_headers`** (Cloudflare Pages):
```
/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(self), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://api.example.com; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'
```
(`camera=(self)` allows the photo-capture option on the file input if you use it; adjust to your final implementation. Replace `example.com` with your domain.)

### 15.2 Management dashboard (`admin/`)
**Stack:** Vite, React, **Refine**, Ant Design (best-supported UI kit for Refine), React Router, a chart library (for example Recharts).

**Important:** Refine's official Strapi data provider targets **Strapi v4**. Strapi 5 changed response shapes (flattened attributes, `documentId` instead of numeric `id`). Because all management endpoints are our own custom routes returning a flat, predictable format, we will write a **small custom data provider and auth provider** (on the order of a few hundred lines). This is a scoped work item, and Spike 4 proves it.

**Pages**

| Page | Functionality |
|---|---|
| Login | Strapi login (Access has already authenticated the person) |
| Overview | KPIs (counts by type, status, priority), 30-day trend, average rating, urgent/new queue |
| Submissions | Search, filters, sortable list, detail drawer: fields, images, history, notes, status change, priority change, spam flag |
| Product demand | Ranked demand groups, match-suggestion review queue, merge/split |
| Feedback analysis | Rating distribution, top feedback categories, trends, recent complaints |
| Reports | Date-range filters, CSV export |
| Settings | Category management (disable/enable, order), audit log viewer. Manager-user administration happens in the local Strapi admin panel. |

**Security notes**
- The JWT is stored in `localStorage` (Refine default). Any XSS becomes account takeover, so **never render customer text as HTML**, and keep the strict CSP.
- Short JWT lifetime (Section 16.2) limits exposure.
- Initial role: one `Manager`. The `Branch` table and `branch` field mean future per-branch roles don't require a redesign.

---

## 16. Security and privacy

### 16.1 Control summary

| Area | Control |
|---|---|
| Edge | Cloudflare proxy, TLS, WAF custom rule for `api.`, rate-limit rule, Bot Fight Mode |
| Bots | Mandatory Turnstile, honeypot, Nginx rate limits, spam flag and moderation view |
| Admin access | Cloudflare Access (MFA via IdP) → Access JWT validated in Strapi → Strapi login → Manager role |
| Route exposure | Exact-match allow-list on `api.`, restricted list on `admin.`, no public Strapi `/admin` |
| Mass assignment | Custom routes with field whitelist; server owns status, priority, reference, branch |
| Uploads | Content sniffing, re-encode, EXIF removal, size/count/pixel limits, private storage, authenticated access |
| Database | No published port, strong password, internal network only |
| Secrets | `.env` only, excluded from Git, never reused; tunnel token via env var |
| Containers | Non-root Strapi, pinned images, memory limits, log rotation |
| XSS | React escaping, no HTML rendering of user text, CSP on both frontends |
| Export | Formula-injection sanitisation |
| Audit | Status history, audit log for sensitive changes |

### 16.2 Strapi hardening checklist
- **Users & Permissions:** disable public registration; email confirmation off (accounts are created by the super admin); no Public permissions on any content type; the `Manager` role has no generated-route permissions, only the custom routes.
- **JWT:** set a short expiry (for example 1 hour). If your Strapi 5 version supports refresh-token mode, evaluate it. **Verify** in the docs.
- **Access JWT middleware** on `/api/manage/*`, `/api/auth/local`, `/api/users/me`: verify the `Cf-Access-Jwt-Assertion` header signature against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, check the `aud` claim equals `ACCESS_AUD`, and require the request host to equal `ADMIN_HOSTNAME`. Reject otherwise. (`ACCESS_JWT_REQUIRED=false` is allowed only in the local override.)
- **Middlewares (`config/middlewares.ts`):** restrict `strapi::cors` to `CORS_ORIGINS` (GET, POST, OPTIONS, no credentials); set `strapi::body` limits explicitly (small JSON/text limits and `formidable.maxFileSize` ≈ 5 MB); remove `strapi::poweredBy`.
- **Proxy trust:** enable proxy trust in `config/server.ts` so Strapi reads the forwarded client IP and protocol. The exact option shape differs between versions. **Verify** against the Strapi 5 server configuration docs.
- **Local admin panel:** it is served over plain HTTP at `localhost:1337/admin` while `NODE_ENV=production`. Strapi's secure-cookie behaviour can break admin login in that configuration. **Test this early** (Spike 2); the fix is typically a cookie/proxy setting in `config/admin.ts` and `config/server.ts`, or running the admin panel from a temporary dev-mode container for administration.
- **Telemetry:** disable Strapi telemetry.

### 16.3 Privacy
- **Data minimisation:** no name, email, phone, device identifiers or IP stored in the application database.
- **Free text and photos are personal-data risks.** The form warns users, and managers can delete images and redact submissions.
- **IP addresses** exist transiently at Cloudflare, in the Nginx (not logged on `api.`), and in memory for rate limiting and Turnstile. Document this in the privacy notice.
- **Privacy notice:** required on the form: what is collected, why, retention, who sees it, and how to request removal. Because customers are anonymous, removal requests need a defined handling process (for example by reference number).
- **Retention:** nightly job purges by policy (defaults in `.env`: images 12 months, submissions 24 months, spam 30 days; confirm with the business).
- **Legal basis:** identify which data-protection law applies to your business and location (decision D3) before launch.

---

## 17. Backup and recovery

### 17.1 What is protected

| Data | Location | Backup |
|---|---|---|
| PostgreSQL | volume `yvos_postgres_data` | nightly `pg_dump -Fc` |
| Images | volume `yvos_private_uploads` | nightly tar archive |
| Config and secrets | `.env`, Cloudflare settings | stored separately in a password manager; Cloudflare configuration documented |
| Source code | Git repository | pushed to a private remote |

### 17.2 Strategy
- Nightly scheduled backup (Windows Task Scheduler).
- Local copy kept 14 days; encrypted copy synced to R2 with lifecycle expiry (for example 90 days).
- Also take an on-demand backup **before every deployment**.
- **Restoration is tested before real customer submissions are accepted**, and re-tested quarterly.

### 17.3 `scripts/backup.ps1` (outline)
```powershell
$ErrorActionPreference = "Stop"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dir   = Join-Path $PSScriptRoot "..\backups"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

# Database (use docker cp; PowerShell's > redirection corrupts binary output)
docker exec yvos-postgres sh -c 'pg_dump -U "$POSTGRES_USER" -Fc -f /tmp/db.dump "$POSTGRES_DB"'
docker cp yvos-postgres:/tmp/db.dump "$dir\db-$stamp.dump"
docker exec yvos-postgres rm /tmp/db.dump

# Images
docker run --rm -v yvos_private_uploads:/data:ro -v "${dir}:/backup" alpine `
  tar czf "/backup/uploads-$stamp.tar.gz" -C /data .

# Offsite, encrypted via an rclone crypt remote layered on R2
rclone copy "$dir" r2crypt:yvos-backups --include "*-$stamp.*"

# Prune local copies older than 14 days
Get-ChildItem $dir | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-14) } | Remove-Item
```

### 17.4 Restore drill
1. Stop `strapi` and `gateway` (not the database container).
2. Restore the database from the dump with `pg_restore --clean --if-exists` into the Postgres container.
3. Extract the uploads archive back into the `yvos_private_uploads` volume.
4. Start `strapi` and `gateway`, then run the smoke test and open a few submissions with images.
5. Record how long it took and what was missing. Fix the procedure and repeat.

---

## 18. Operations

### 18.1 Monitoring
- Cloudflare Tunnel health notification, plus an external uptime monitor on the customer portal and a public API route.
- Strapi `/_health` for container health, and `docker compose ps` checks.
- Disk-space and volume-size alerts (images can grow quickly).
- Structured Strapi logs with no personal data. Consider an error tracker later.

### 18.2 Deployment and update procedure
1. Take a backup (`backup.ps1`).
2. Pull or build the new version. Test the new image tags first.
3. `docker compose up -d --build`
4. Run `scripts/smoke-test.ps1` and `scripts/gateway-matrix-test.ps1`.
5. Roll back by redeploying the previous tagged images and, if the schema changed, restoring the pre-deploy backup.
6. Deploy the customer portal separately with `wrangler pages deploy` or via Git. Pages keeps previous deployments, so rollback is instant.

### 18.3 Notifications
- **Urgent submissions** (especially `food_safety`) trigger an immediate email to `ALERT_EMAIL_TO` via SMTP (any provider). A chat webhook is an optional addition.
- Alert contains reference, type and priority, with a link to the dashboard, but not the customer's free text. Keep sensitive content inside the dashboard.
- A daily digest of new submissions is optional.

### 18.4 Retention job
Nightly Strapi cron: delete expired images and files, delete or anonymise old submissions, purge spam, vacuum audit entries per policy.

---

## 19. Testing strategy

| Area | Tests |
|---|---|
| **Gateway matrix** (`gateway-matrix-test.ps1`) | From `api.`: only the two public routes respond; `/api/manage/*`, `/api/auth/local`, `/api/users/*`, `/admin`, `/api/upload` return 404. From `admin.`: allowed routes only. Unknown host → connection closed. |
| **Permissions** | Anonymous cannot read, update or delete anything; Manager only reaches intended routes; manage routes fail without a valid Access JWT, even with a valid Strapi JWT. |
| **Intake** | Each type's validation matrix, forbidden fields rejected, server-owned fields cannot be set, idempotent retry, honeypot, Turnstile failure (fail closed), concurrent submissions produce unique references. |
| **Images** | EXIF/GPS removed; renamed non-images rejected; SVG/GIF/animated rejected; oversize rejected; pixel-bomb rejected; polyglot files re-encoded; nothing orphaned on failure; unauthenticated image fetch fails. |
| **Workflow** | Only allowed transitions; history written on every path including Strapi admin edits. |
| **Duplicate detection** | Fixture set (including the Milo examples) producing expected suggestions and no auto-merges. |
| **Export** | Formula-injection cells are neutralised. |
| **Load** | Simulated QR-code burst on the submit endpoint (for example with k6) on the actual host and tunnel. |
| **Front-end** | Accessibility checks (axe), real low-end Android device on throttled network, offline/retry behaviour. |
| **Resilience** | Stop the tunnel and Strapi: customer portal degrades gracefully. Reboot Windows: everything returns without manual action. |
| **Recovery** | The full restore drill (Section 17.4). |

CI (GitHub Actions or similar): lint, type-check, build all three apps, run API and permission tests against a Compose-based test stack.

---

## 20. Implementation roadmap

Each milestone has acceptance criteria. Don't start the next until they are met.

| # | Milestone | Acceptance criteria |
|---|---|---|
| **M0** | Decisions and spikes (Section 22–23) | Spikes 1–5 pass and open decisions are answered |
| **M1** | Infrastructure | Domain on Cloudflare; Pages shows a placeholder; four containers run; tunnel healthy; Access gates `admin.`; gateway matrix test passes |
| **M2** | Backend core | Content types, enums, contract file; custom intake route; reference generator; status service with history middleware; Manager auth and Access JWT middleware; permission tests green |
| **M3** | Image pipeline | All Section 13 requirements; image tests green |
| **M4** | Customer portal | Four flows, image upload, Turnstile, offline-safe retry, confirmation with reference; deployed on Pages; accessibility pass |
| **M5** | Dashboard: operations | Login, submission list/filter/detail, notes, status and priority, image viewing, spam handling |
| **M6** | Insights | Demand groups, match suggestions, analytics pages, safe CSV export |
| **M7** | Operations and hardening | Backups plus R2 sync, **successful restore drill**, monitoring, alerts, retention job, urgent notifications, load test, security review |
| **M8** | Pilot launch | One store, QR codes live, two-week review; then decide on VPS migration (Section 5.2) |

---

## 21. Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Windows host downtime | High | Medium | Section 5 hardening; Pages keeps the form visible; plan VPS move |
| Spam or abuse via public endpoint | High | Medium | Turnstile, WAF rate limit, Nginx limit, honeypot, spam state |
| Personal data in free text or photos | Medium | High | Warnings, deletion tools, retention job, privacy notice |
| Schema sync drops data on deploy | Low | High | Backup before deploy, migrations, review diffs |
| Disk exhaustion from images | Medium | Medium | Re-encode, quotas, monitoring, retention |
| Refine/Strapi 5 integration effort underestimated | Medium | Low | Custom flat API and small custom provider; Spike 4 |
| Access JWT / cookie misconfiguration | Medium | High | Spike 2 and 3, gateway matrix test |
| Backup untested or stale | Medium | High | Restore drill before launch, quarterly repeat, backup-age alert |
| Single-person knowledge | Medium | Medium | This document, scripts, runbooks |
| Docker Desktop licensing | Low–Med | Medium | Check terms; migrate to a Linux host if required |

---

## 22. Spikes (do these first)

| # | Question | Pass condition |
|---|---|---|
| 1 | Does Pages → `api.` work cross-origin with Turnstile through the tunnel? | A test form posts successfully; CORS and CSP are correct |
| 2 | Does the Strapi 5 admin panel work at `localhost:1337/admin` in production mode, and does the API behave behind Nginx + tunnel (proxy, cookies, client IP)? | Admin login works; Strapi logs the real client IP |
| 3 | Can Strapi validate the Cloudflare Access JWT? | Valid token passes; missing, expired or wrong-audience token is rejected |
| 4 | Can a custom Refine data and auth provider list and edit data from custom Strapi routes? | List, detail and status-change work in a minimal Refine app |
| 5 | Does the image pipeline strip EXIF and fit within the limits using real phone photos? | GPS gone; typical phone photo accepted after client resize |

---

## 23. Open decisions

| ID | Decision | My recommendation |
|---|---|---|
| D1 | Do you own a domain you can put on Cloudflare? | Required for production; buy one if not |
| D2 | Windows pilot host, or a small Linux server from the start? | Windows for the pilot; migrate before wide rollout |
| D3 | Which data-protection law applies? | Confirm before launch; it drives the notice and retention |
| D4 | Retention periods | Defaults in Section 9; confirm with the business |
| D5 | Is anonymity strict, or do you want an optional consented contact field so you can respond? | Decide now. It changes the data model and privacy position |
| D6 | Languages for the customer portal | Decide before building the forms |
| D7 | Alert channel for urgent items | Email first, chat optional |
| D8 | Final category list, feedback categories and status names | Review Section 11.2 with store management |
| D9 | Who are the Manager users, and which identity provider will enforce MFA? | Google or Microsoft accounts they already use |
| D10 | Docker Desktop licence status | Check before relying on it |

---

## Appendix A: Changes from v0.1

| Area | v0.1 | v0.2 |
|---|---|---|
| Customer portal | Next.js container | Static Vite SPA on Cloudflare Pages |
| Containers | Six | Four |
| API exposure | `/api/` proxied to Strapi on both hostnames, admin routes reachable from customer side | Separate `api.` host with exact allow-list; admin routes only on `admin.` |
| Admin protection | Access plus app login, bypassable | Access, Access JWT validated in Strapi, host check, login, role |
| Public create | Generated Strapi route | Custom route with whitelist; Turnstile mandatory |
| Image upload | Separate public endpoint per submission | Single atomic multipart request, EXIF stripping, re-encoding |
| Image viewing | Unspecified | Authenticated blob fetch |
| Duplicate detection | Synchronous, simple text matching "later" | Asynchronous with `pg_trgm` from the start, human confirmation |
| Data model | Wide table, overlapping Request Match/Duplicate group | Validation matrix, Demand Groups, Match Suggestions, Branch table, counters, indexes |
| Backups | Local folder | Local plus encrypted offsite copy to R2, restore drill |
| Host risk | Not mentioned | Documented with mitigations and migration path |
| Refine integration | Assumed "Strapi 5 adapter" | Custom provider scoped and spiked |

## Appendix B: Command reference

```powershell
docker compose config                 # validate configuration
docker compose up -d --build          # build and start
docker compose ps                     # status
docker compose logs -f strapi         # follow one service
docker compose restart gateway        # restart one service
.\scripts\backup.ps1                  # backup now
# NEVER: docker compose down -v       # deletes the data volumes
# NEVER: Docker Desktop "Reset / Clean / Purge data"
```

## Appendix C: Alternative considered: fully serverless on Cloudflare

If the real goal is to remove the local PC from the picture, the backend could be rebuilt on **Cloudflare Workers + D1 (SQLite) or Hyperdrive + R2 + Access**. This would eliminate host downtime, the Tunnel and Docker. It would not use Strapi or Refine's Strapi integration, so you would write the API, auth, validation and image pipeline yourself (D1 lacks `pg_trgm`, so fuzzy matching would need a different approach). I'd only choose this if the Windows-host risk is unacceptable and you're willing to rebuild the backend. For this project's scale, the Windows pilot with a Pages front end and a later move to a small Linux server gives most of the resilience for much less work.

---

If you'd like, the next step is **M0 and M1**. I can write the five spikes as concrete step-by-step tasks, or generate the starter Strapi content-type schemas and `contracts/submission-rules.json` from Section 11. Please also answer decisions D1, D2 and D5 first, since they affect the most downstream work.