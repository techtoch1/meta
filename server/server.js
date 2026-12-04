// Serves the checklist and a small read-only Meta scan API. No dependencies. Node 18+.
// Access tokens stay in server memory, keyed by an HttpOnly cookie. The browser never sees them.
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loginUrl, exchangeCode, listBusinesses, scan } from "./graph.js";
import { buildReport } from "./report.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const REDIRECT = `${BASE_URL}/auth/callback`;
const TTL = 60 * 60 * 1000; // sessions last one hour

const sessions = new Map(); // sid -> {token, state, exp}
const sweep = setInterval(() => { for (const [k, v] of sessions) if (v.exp < Date.now()) sessions.delete(k); }, 60000);
sweep.unref();

const cookie = (req) => Object.fromEntries((req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).filter((c) => c[0]));
function session(req, res, create = false) {
  let sid = cookie(req).sid, s = sid && sessions.get(sid);
  if (s && s.exp < Date.now()) { sessions.delete(sid); s = null; }
  if (!s && create) {
    sid = crypto.randomBytes(24).toString("hex"); s = { exp: Date.now() + TTL };
    sessions.set(sid, s);
    const secure = BASE_URL.startsWith("https") ? "; Secure" : "";
    res.setHeader("Set-Cookie", `sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${TTL / 1000}${secure}`);
  }
  return s;
}
const json = (res, code, body) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(body)); };
const configured = () => Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE_URL);
  try {
    if (url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(fs.readFileSync(path.join(root, "guide.html")));
    }
    if (url.pathname === "/checklist") { // staff checklist (fragment): add a doctype and viewport
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' + fs.readFileSync(path.join(root, "index.html")));
    }
    if (url.pathname === "/api/status") {
      const s = session(req, res);
      return json(res, 200, { configured: configured(), connected: Boolean(s && s.token) });
    }
    if (url.pathname === "/auth/login") {
      if (!configured()) return json(res, 503, { error: "META_APP_ID and META_APP_SECRET are not set." });
      const s = session(req, res, true); s.state = crypto.randomBytes(16).toString("hex");
      res.writeHead(302, { Location: loginUrl(REDIRECT, s.state) }); return res.end();
    }
    if (url.pathname === "/auth/callback") {
      const s = session(req, res);
      if (!s || !s.state || url.searchParams.get("state") !== s.state) return json(res, 400, { error: "Invalid state. Start the connection again." });
      s.state = null;
      if (url.searchParams.get("error")) { res.writeHead(302, { Location: "/checklist?meta=denied" }); return res.end(); }
      s.token = await exchangeCode(url.searchParams.get("code"), REDIRECT);
      s.exp = Date.now() + TTL;
      res.writeHead(302, { Location: "/checklist?meta=connected" }); return res.end();
    }
    if (url.pathname === "/auth/logout" && req.method === "POST") {
      const sid = cookie(req).sid; if (sid) sessions.delete(sid);
      res.setHeader("Set-Cookie", "sid=; Max-Age=0; Path=/"); return json(res, 200, { ok: true });
    }
    if (url.pathname.startsWith("/api/")) {
      const s = session(req, res);
      if (!s || !s.token) return json(res, 401, { error: "Not connected to Meta." });
      if (url.pathname === "/api/businesses") return json(res, 200, { businesses: await listBusinesses(s.token) });
      if (url.pathname === "/api/scan" && req.method === "POST") {
        const id = url.searchParams.get("business");
        if (!/^\d+$/.test(id || "")) return json(res, 400, { error: "business must be a numeric ID." });
        const allowed = (await listBusinesses(s.token)).some((b) => b.id === id);
        if (!allowed) return json(res, 403, { error: "That portfolio is not available to this login." });
        return json(res, 200, buildReport(await scan(s.token, id)));
      }
    }
    json(res, 404, { error: "Not found" });
  } catch (e) {
    json(res, 502, { error: e.message });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(PORT, () => console.log(`Checklist on ${BASE_URL}${configured() ? "" : " (Meta not configured: set META_APP_ID and META_APP_SECRET)"}`));
export default server;
