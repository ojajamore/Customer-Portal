import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const data = JSON.parse(readFileSync(join(here, "tasks.json"), "utf8"));
const { meta, sprints } = data;

const cell = (s) => String(s).replace(/\|/g, "\\|");
const totalTasks = sprints.reduce((n, s) => n + s.tasks.length, 0);
const totalHours = (totalTasks * meta.minutesPerTask) / 60;

const sprintRows = sprints
  .map((s) => {
    const hours = ((s.tasks.length * meta.minutesPerTask) / 60).toFixed(1);
    return `| **${s.id}** | ${cell(s.name)} | ${s.tasks.length} | ${hours} h | ${cell(s.goal)} |`;
  })
  .join("\n");

const sprintSections = sprints
  .map((s) => {
    const hours = ((s.tasks.length * meta.minutesPerTask) / 60).toFixed(1);
    const rows = s.tasks
      .map((t) => `| ${t.id} | ${cell(t.title)} | ${cell(t.done)} |`)
      .join("\n");
    return `### ${s.id} — ${s.name}

**Goal:** ${s.goal}  
**Budget:** ${s.tasks.length} tasks × ${meta.minutesPerTask} min ≈ ${hours} h

| ID | Task (≤ ${meta.minutesPerTask} min) | Done when |
|---|---|---|
${rows}
`;
  })
  .join("\n");

const md = `# Implementation Plan — Your Voice, Our Shelves

- **Source:** \`Technical_Design_Document.md\` v0.2 (M0–M8)
- **Plan version:** ${meta.version}
- **Scope:** ${sprints.length} sprints · ${totalTasks} tasks · ≈ ${totalHours.toFixed(1)} focused hours
- **Constraint:** every task is scoped to ${meta.minutesPerTask} minutes or less, with an explicit "done when".

Track it visually in \`sprint-board.html\` (drag cards between columns; progress is saved in the browser).

---

## 1. What changed, and why

The design assumed an owned domain on Cloudflare. There is no domain and no budget, so the edge layer is replaced. Everything else in the TDD stands.

| TDD v0.2 | Free replacement | Consequence |
|---|---|---|
| \`feedback.example.com\` on Pages (custom domain) | \`https://<project>.pages.dev\` | Free, stable, always online. Custom domain dropped. |
| \`api.example.com\` via named Cloudflare Tunnel | Tailscale **Funnel** on port 443 → gateway :8080 | Public, auto-TLS, stable URL. Shoppers install nothing. Named tunnel needs a domain, so it is gone. |
| \`admin.example.com\` behind Cloudflare Access (MFA) | Tailscale **Serve** on port 8443, tailnet-only, plus Nginx identity-header check plus Strapi login | Stronger isolation than Access in one respect (the port is not on the internet at all). Managers must join the tailnet — free, 3 users included. |
| Cloudflare Access JWT validated in Strapi | \`Tailscale-User-Login\` header, trusted only from loopback, optional email allow-list, then Strapi JWT + \`Manager\` role | Same three-gate model, one gate changes vendor. |
| Cloudflare WAF + edge rate limiting | Nginx \`limit_req\` zones, Strapi validation, Turnstile, honeypot, application counters | No edge WAF. Limits are per-IP at the gateway; tune with real traffic. |
| Cloudflare R2 for encrypted backups | R2 (works without a domain) or a second physical disk | R2 is an S3 API, not a web host, so no domain is required. Keep it optional. |
| 4 containers (incl. \`cloudflared\`) | 3 containers: \`postgres\`, \`strapi\`, \`gateway\` + Tailscale as a host service | One less container. Tailscale must run on the host (not in Docker) so Serve can inject identity headers. |
| \`server_name\`-based vhosts in Nginx | Two listeners: 8080 public, 8081 admin | Hostnames no longer distinguish traffic, so the allow-list moves from \`server_name\` to port plus path. |
| CSP \`connect-src\` to \`api.example.com\` | \`connect-src\` to \`https://<node>.<tailnet>.ts.net\` | Update in \`customer/public/_headers\` and in the API CORS list. |
| Tunnel health notification | External uptime monitor on the public categories route | Tailscale Funnel has no built-in alerting. |

**Turnstile still works.** The widget is bound to the \`pages.dev\` hostname, and siteverify runs server-side on the API — no domain involved.

**What we give up, explicitly:** edge WAF and bot rules, Cloudflare Access as the MFA gate, a vanity hostname, and one click of dashboard visibility. Accepted for a pilot; all revisit-able if a domain is bought later (append S7 tasks 1:1).

---

## 2. Ground rules for executing this plan

1. **One task, one sitting, then stop.** Never start the next task because the current one is almost done.
2. **A task is complete only when its "done when" is literally true.** Not "looks right".
3. **Never run \`docker compose down -v\`** or Docker Desktop "Reset / Clean / Purge data". Both destroy the data volumes.
4. **Back up before any deploy** once real submissions exist.
5. **Do not skip S1.** The five spikes are the only cheap place to discover that the free stack does not do something.
6. **The contract file is the source of truth.** If a form and the backend disagree, the contract wins.
7. Tasks are ordered. Within a sprint, work top to bottom; across sprints, finish the sprint.

---

## 3. Sprint index

| Sprint | Name | Tasks | Budget | Goal |
|---|---|---|---|---|
${sprintRows}

**Total:** ${totalTasks} tasks ≈ ${totalHours.toFixed(1)} hours of focused work (~${Math.ceil(totalHours / 6)} working days at 6 focused hours a day).

---

## 4. The tasks

${sprintSections}
---

## 5. Critical path

\`T001–T010\` → \`S1 spikes\` → \`T039–T056 contracts\` → \`T077–T101 data model\` → \`T102–T139 intake\` → \`T160–T182 gateway\` → \`T224–T253 dashboard\` → \`S11 ops\` → \`S12 launch\`.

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
- Every submission produces a unique \`YVOS-YYYY-NNNNNN\` reference.
- A manager can triage, change status, add notes, merge demand and export a CSV.
- Images are re-encoded with no EXIF, served only to authenticated managers.
- A restore drill has succeeded and the timing is recorded.
- The gateway matrix test is green and the uptime monitor is live.
`;

writeFileSync(join(root, "IMPLEMENTATION_PLAN.md"), md, "utf8");

const template = readFileSync(join(here, "board.template.html"), "utf8");
const payload = JSON.stringify({ meta, sprints }).replace(/</g, "\\u003c");
const html = template.replace("/*__TASKS_JSON__*/ null", payload);
writeFileSync(join(root, "sprint-board.html"), html, "utf8");

console.log(`Wrote IMPLEMENTATION_PLAN.md and sprint-board.html`);
console.log(`${sprints.length} sprints, ${totalTasks} tasks, ${totalHours.toFixed(1)} h`);
