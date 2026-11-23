// Spike 1 helper — throwaway echo server. Never deployed.
// Proves: Pages -> Tailscale Funnel -> local service, with CORS and Turnstile.
// Run with:  node --env-file=.env spikes/echo/server.mjs
import { createServer } from "node:http";

const PORT = Number(process.env.PORT || 8099);
const MAX_BODY = 1024 * 1024;
const TURNSTILE_SECRET = process.env.TURNSTILE_SECRET_KEY || "";
const TURNSTILE_READY = TURNSTILE_SECRET && !TURNSTILE_SECRET.startsWith("REPLACE_WITH_");

async function verifyTurnstile(token, ip) {
  if (!TURNSTILE_READY) return { skipped: "TURNSTILE_SECRET_KEY not set in .env" };
  if (!token) return { success: false, "error-codes": ["missing-token"] };
  const form = new URLSearchParams({ secret: TURNSTILE_SECRET, response: token });
  if (ip) form.append("remoteip", ip);
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    return await r.json();
  } catch (e) {
    return { success: false, "error-codes": ["siteverify-unreachable"], detail: e.message };
  }
}

const server = createServer(async (req, res) => {
  const origin = req.headers.origin || "";
  const allowedOrigins = (process.env.CORS_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean);
  const cors = {
    "Access-Control-Allow-Origin": allowedOrigins.includes(origin) ? origin : "",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Cf-Turnstile-Response",
    "Access-Control-Expose-Headers": "Access-Control-Allow-Origin, Access-Control-Allow-Methods, Access-Control-Max-Age",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };

  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    console.log(`${req.method} ${req.url} -> 204 preflight (origin=${origin})`);
    return;
  }

  const chunks = [];
  let size = 0;
  req.on("data", (c) => {
    size += c.length;
    if (size > MAX_BODY) {
      res.writeHead(413, cors);
      res.end("too large");
      req.destroy();
      return;
    }
    chunks.push(c);
  });

  req.on("end", async () => {
    const body = Buffer.concat(chunks).toString("utf8");
    if (req.url.startsWith("/whoami")) {
      const who = {
        identity: req.headers["tailscale-user-login"] || null,
        name: req.headers["tailscale-user-name"] || null,
        forwardedFor: req.headers["x-forwarded-for"] || null,
        forwardedProto: req.headers["x-forwarded-proto"] || null,
        host: req.headers.host || null,
        userAgent: req.headers["user-agent"] || null,
      };
      res.writeHead(200, { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(who, null, 2));
      console.log(`GET /whoami identity=${who.identity || "-"} xff=${who.forwardedFor || "-"}`);
      return;
    }

    let parsed = null;
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = null;
    }
    const token = parsed?.turnstileToken || req.headers["cf-turnstile-response"] || "";
    const clientIp = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress;
    const turnstile = await verifyTurnstile(token, clientIp);

    const payload = {
      ok: true,
      method: req.method,
      url: req.url,
      remoteAddress: req.socket.remoteAddress,
      origin,
      turnstile,
      headers: req.headers,
      bodyBytes: size,
      body: body.replace(/"turnstileToken":"[^"]+"/, '"turnstileToken":"<redacted>"').slice(0, 2000),
    };
    res.writeHead(200, { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(payload, null, 2));
    console.log(
      `${req.method} ${req.url} -> 200 (${size} bytes, xff=${clientIp}, turnstile=${turnstile.skipped ? "skipped" : turnstile.success ? "valid" : "rejected"})`,
    );
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`echo listening on http://127.0.0.1:${PORT} — turnstile ${TURNSTILE_READY ? "wired" : "skipped (no secret)"}`);
});
