// HTTP server: JSON API for the team portal plus static files. No dependencies.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { openDb } from "./db.js";
import { hashPassword, verifyPassword, DUMMY_HASH, sha, newToken, passwordProblem } from "./auth.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SESSION_MS = 12 * 3600 * 1000;
const ACCESS = ["none", "investigating", "requested", "claim", "recovered"];
const VERIFY = ["not_started", "gathering", "domain", "submitted", "approved", "rejected"];
const SECTIONS = ["assets", "access", "verify", "health"];
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };
const now = () => new Date().toISOString();
const str = (v, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const bad = (msg) => new HttpError(400, msg);

const FILE_TYPES = { // extension -> [mime, magic-byte check]
  pdf: ["application/pdf", (b) => b.subarray(0, 5).toString("latin1") === "%PDF-"],
  png: ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  jpg: ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  webp: ["image/webp", (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"],
  heic: ["image/heic", (b) => b.subarray(4, 8).toString("latin1") === "ftyp"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", (b) => b[0] === 0x50 && b[1] === 0x4b],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", (b) => b[0] === 0x50 && b[1] === 0x4b],
};
FILE_TYPES.jpeg = FILE_TYPES.jpg; FILE_TYPES.heif = FILE_TYPES.heic;
const safeName = (n) => String(n || "file").replace(/[\u0000-\u001f\\/:*?"<>|]+/g, "_").trim().slice(0, 120) || "file";

export function createApp({ dbPath = ":memory:", uploadsDir, maxFileBytes = 10 * 1024 * 1024 } = {}) {
  const db = openDb(dbPath);
  const uploads = uploadsDir || (dbPath === ":memory:" ? fs.mkdtempSync(path.join(os.tmpdir(), "uploads-")) : path.join(path.dirname(dbPath), "uploads"));
  fs.mkdirSync(uploads, { recursive: true });
  db.exec(`CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE, doc TEXT NOT NULL, name TEXT NOT NULL,
    mime TEXT NOT NULL, size INTEGER NOT NULL, stored TEXT NOT NULL, user_id INTEGER REFERENCES users(id), at TEXT NOT NULL
  ); CREATE INDEX IF NOT EXISTS files_client ON files(client_id);`);
  const q = (sql) => db.prepare(sql);
  const fails = new Map(); // login throttle: key -> {n, until}

  const log = (clientId, userId, kind, text) =>
    q("INSERT INTO activity (client_id,user_id,at,kind,text) VALUES (?,?,?,?,?)").run(clientId, userId, now(), kind, text);

  async function body(req) {
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > 262144) throw new HttpError(413, "Request too large."); chunks.push(c); }
    if (!chunks.length) return {};
    try { const v = JSON.parse(Buffer.concat(chunks).toString()); return v && typeof v === "object" ? v : {}; } catch { throw bad("Invalid JSON."); }
  }
  async function rawBody(req, max) {
    if (Number(req.headers["content-length"] || 0) > max) throw new HttpError(413, `That file is too large. The limit is ${Math.round(max / 1048576)} MB.`);
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > max) throw new HttpError(413, `That file is too large. The limit is ${Math.round(max / 1048576)} MB.`); chunks.push(c); }
    return Buffer.concat(chunks);
  }
  const cookies = (req) => Object.fromEntries((req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).filter((c) => c[0]));
  const secure = (req) => req.headers["x-forwarded-proto"] === "https";
  const setCookie = (req, res, token, maxAge) =>
    res.setHeader("Set-Cookie", `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure(req) ? "; Secure" : ""}`);

  function currentUser(req, res) {
    const tok = cookies(req).sid; if (!tok) return null;
    const s = q("SELECT s.id AS sid, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?").get(sha(tok));
    if (!s || s.expires_at < Date.now() || !s.active) return null;
    if (s.expires_at - Date.now() < SESSION_MS / 2) { // slide the session
      q("UPDATE sessions SET expires_at = ? WHERE id = ?").run(Date.now() + SESSION_MS, s.sid); setCookie(req, res, tok, SESSION_MS / 1000);
    }
    return { id: s.id, email: s.email, name: s.name, role: s.role, sessionId: s.sid };
  }
  const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, active: !!u.active, last_login: u.last_login, created_at: u.created_at });

  function clientRow(c) {
    const data = JSON.parse(c.data || "{}");
    const answers = (data.health && data.health.answers) || {};
    return {
      id: c.id, name: c.name, contact_name: c.contact_name, contact_role: c.contact_role, phone: c.phone, email: c.email, country: c.country,
      review_date: c.review_date, notes: c.notes, archived: !!c.archived, created_at: c.created_at, updated_at: c.updated_at,
      access_status: (data.access && data.access.status) || "none", verify_status: (data.verify && data.verify.status) || "not_started",
      health_issues: Object.values(answers).filter((a) => a === "n").length, health_answered: Object.values(answers).filter(Boolean).length,
    };
  }

  /* ---------- API ---------- */
  async function api(req, res, url) {
    const method = req.method, p = url.pathname, json = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };
    if (method !== "GET") { // CSRF: custom header and same-origin
      if (req.headers["x-requested-with"] !== "aligned") throw new HttpError(403, "Forbidden.");
      const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) throw new HttpError(403, "Forbidden.");
    }
    if (p === "/api/login" && method === "POST") {
      const b = await body(req), email = str(b.email, 200).toLowerCase(), pw = typeof b.password === "string" ? b.password : "";
      const key = email + "|" + (req.headers["x-forwarded-for"] || req.socket.remoteAddress), f = fails.get(key);
      if (f && f.n >= 5 && f.until > Date.now()) throw new HttpError(429, "Too many attempts. Try again in a few minutes.");
      const u = q("SELECT * FROM users WHERE email = ?").get(email);
      const ok = await verifyPassword(pw, u ? u.pw_hash : DUMMY_HASH);
      if (!u || !ok || !u.active) {
        const n = (f && f.until > Date.now() ? f.n : 0) + 1; fails.set(key, { n, until: Date.now() + 15 * 60000 });
        throw new HttpError(401, "Email or password is not right.");
      }
      fails.delete(key);
      const tok = newToken();
      q("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,?)").run(sha(tok), u.id, Date.now() + SESSION_MS);
      q("UPDATE users SET last_login = ? WHERE id = ?").run(now(), u.id);
      setCookie(req, res, tok, SESSION_MS / 1000);
      return json(200, { user: publicUser(u) });
    }
    const me = currentUser(req, res);
    if (!me) throw new HttpError(401, "Please sign in.");
    const admin = () => { if (me.role !== "admin") throw new HttpError(403, "Only an admin can do this."); };
    let m;

    if (p === "/api/me" && method === "GET") return json(200, { user: me });
    if (p === "/api/logout" && method === "POST") { q("DELETE FROM sessions WHERE id = ?").run(me.sessionId); setCookie(req, res, "", 0); return json(200, { ok: true }); }
    if (p === "/api/me/password" && method === "POST") {
      const b = await body(req), u = q("SELECT * FROM users WHERE id = ?").get(me.id);
      if (!(await verifyPassword(String(b.current || ""), u.pw_hash))) throw new HttpError(400, "Your current password is not right.");
      const prob = passwordProblem(b.next); if (prob) throw bad(prob);
      q("UPDATE users SET pw_hash = ? WHERE id = ?").run(await hashPassword(b.next), me.id);
      q("DELETE FROM sessions WHERE user_id = ? AND id != ?").run(me.id, me.sessionId);
      return json(200, { ok: true });
    }

    /* team */
    if (p === "/api/users" && method === "GET") { admin(); return json(200, { users: q("SELECT * FROM users ORDER BY name").all().map(publicUser) }); }
    if (p === "/api/users" && method === "POST") {
      admin(); const b = await body(req), email = str(b.email, 200).toLowerCase(), name = str(b.name, 100), role = b.role === "admin" ? "admin" : "member";
      if (!EMAIL.test(email)) throw bad("Enter a valid email."); if (!name) throw bad("Enter a name.");
      const prob = passwordProblem(b.password); if (prob) throw bad(prob);
      if (q("SELECT 1 FROM users WHERE email = ?").get(email)) throw bad("That email already has an account.");
      const r = q("INSERT INTO users (email,name,role,pw_hash,created_at) VALUES (?,?,?,?,?)").run(email, name, role, await hashPassword(b.password), now());
      return json(201, { user: publicUser(q("SELECT * FROM users WHERE id = ?").get(r.lastInsertRowid)) });
    }
    if ((m = p.match(/^\/api\/users\/(\d+)$/)) && method === "PATCH") {
      admin(); const id = Number(m[1]), u = q("SELECT * FROM users WHERE id = ?").get(id); if (!u) throw new HttpError(404, "Not found.");
      const b = await body(req), name = b.name !== undefined ? str(b.name, 100) || u.name : u.name;
      const role = b.role === "admin" || b.role === "member" ? b.role : u.role, active = b.active === undefined ? u.active : b.active ? 1 : 0;
      if (id === me.id && (role !== "admin" || !active)) throw bad("You can’t remove your own admin access or deactivate yourself.");
      let hash = u.pw_hash; if (b.password) { const prob = passwordProblem(b.password); if (prob) throw bad(prob); hash = await hashPassword(b.password); }
      q("UPDATE users SET name=?, role=?, active=?, pw_hash=? WHERE id=?").run(name, role, active, hash, id);
      if (!active || b.password) q("DELETE FROM sessions WHERE user_id = ?").run(id);
      return json(200, { user: publicUser(q("SELECT * FROM users WHERE id = ?").get(id)) });
    }

    /* clients */
    if (p === "/api/clients" && method === "GET") {
      const term = (url.searchParams.get("q") || "").toLowerCase(), arch = url.searchParams.get("archived") === "1" ? 1 : 0;
      let rows = q("SELECT * FROM clients WHERE archived = ? ORDER BY updated_at DESC").all(arch).map(clientRow);
      if (term) rows = rows.filter((c) => (c.name + " " + c.contact_name + " " + c.email + " " + c.phone).toLowerCase().includes(term));
      return json(200, { clients: rows });
    }
    if (p === "/api/clients" && method === "POST") {
      const b = await body(req), name = str(b.name, 200); if (!name) throw bad("Enter the client’s business name.");
      const t = now(), r = q("INSERT INTO clients (name,contact_name,contact_role,phone,email,country,review_date,notes,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
        .run(name, str(b.contact_name, 200), str(b.contact_role, 200), str(b.phone, 100), str(b.email, 200), str(b.country, 100), str(b.review_date, 10), str(b.notes, 5000), me.id, t, t);
      log(r.lastInsertRowid, me.id, "event", "Client created");
      return json(201, { client: clientRow(q("SELECT * FROM clients WHERE id = ?").get(r.lastInsertRowid)) });
    }
    if ((m = p.match(/^\/api\/clients\/(\d+)(?:\/(data\/(\w+)|notes|files))?$/))) {
      const id = Number(m[1]), c = q("SELECT * FROM clients WHERE id = ?").get(id); if (!c) throw new HttpError(404, "Not found.");
      if (m[2] === "files" && method === "POST") {
        const doc = url.searchParams.get("doc") || "", label = str(url.searchParams.get("label"), 120), name = safeName(url.searchParams.get("name"));
        if (!/^(access|verify):[a-z]{1,20}$/.test(doc)) throw bad("Unknown document.");
        const ext = (name.split(".").pop() || "").toLowerCase(), type = FILE_TYPES[ext];
        if (!type) throw bad("That file type isn’t allowed. Use PDF, JPG, PNG, WEBP, HEIC, DOCX or XLSX.");
        if (q("SELECT COUNT(*) AS n FROM files WHERE client_id = ?").get(id).n >= 200) throw bad("This client has reached the limit of 200 files.");
        const buf = await rawBody(req, maxFileBytes);
        if (!buf.length) throw bad("That file is empty.");
        if (!type[1](buf)) throw bad("The file’s contents don’t match its type (." + ext + "). Check it opens correctly and try again.");
        const stored = crypto.randomBytes(24).toString("hex"); fs.mkdirSync(path.join(uploads, String(id)), { recursive: true });
        fs.writeFileSync(path.join(uploads, String(id), stored), buf, { mode: 0o600 });
        const r = q("INSERT INTO files (client_id,doc,name,mime,size,stored,user_id,at) VALUES (?,?,?,?,?,?,?,?)").run(id, doc, name, type[0], buf.length, stored, me.id, now());
        log(id, me.id, "step", `Uploaded “${name}”${label ? " for " + label : ""}`); q("UPDATE clients SET updated_at = ? WHERE id = ?").run(now(), id);
        return json(201, { file: { id: Number(r.lastInsertRowid), doc, name, size: buf.length } });
      }
      if (!m[2] && method === "GET") {
        const act = q("SELECT a.id,a.at,a.kind,a.text,u.name AS user FROM activity a LEFT JOIN users u ON u.id = a.user_id WHERE a.client_id = ? ORDER BY a.id DESC LIMIT 200").all(id);
        const files = q("SELECT f.id,f.doc,f.name,f.size,f.at,u.name AS user FROM files f LEFT JOIN users u ON u.id = f.user_id WHERE f.client_id = ? ORDER BY f.id").all(id);
        return json(200, { client: clientRow(c), data: JSON.parse(c.data), activity: act, files });
      }
      if (!m[2] && method === "PATCH") {
        const b = await body(req), f = (k, max) => (b[k] !== undefined ? str(b[k], max) : c[k]);
        const name = f("name", 200); if (!name) throw bad("The business name can’t be empty.");
        q("UPDATE clients SET name=?,contact_name=?,contact_role=?,phone=?,email=?,country=?,review_date=?,notes=?,archived=?,updated_at=? WHERE id=?")
          .run(name, f("contact_name", 200), f("contact_role", 200), f("phone", 100), f("email", 200), f("country", 100), f("review_date", 10), f("notes", 5000), b.archived === undefined ? c.archived : b.archived ? 1 : 0, now(), id);
        if (b.archived !== undefined && !!b.archived !== !!c.archived) log(id, me.id, "event", b.archived ? "Client archived" : "Client restored");
        return json(200, { client: clientRow(q("SELECT * FROM clients WHERE id = ?").get(id)) });
      }
      if (m[3] && method === "PUT") {
        if (!SECTIONS.includes(m[3])) throw new HttpError(404, "Not found.");
        const b = await body(req), data = JSON.parse(c.data), before = data[m[3]] || {};
        const logs = Array.isArray(b._log) ? b._log.slice(0, 5).map((x) => str(x, 240)).filter(Boolean) : []; delete b._log;
        if (m[3] === "access" && b.status !== undefined && !ACCESS.includes(b.status)) throw bad("Unknown access status.");
        if (m[3] === "verify" && b.status !== undefined && !VERIFY.includes(b.status)) throw bad("Unknown verification status.");
        data[m[3]] = b;
        const label = { access: ["Access status", {}], verify: ["Verification status", {}] }[m[3]];
        if (label && b.status !== undefined && b.status !== before.status) log(id, me.id, "status", `${label[0]}: ${(before.status || (m[3] === "access" ? "none" : "not_started")).replace("_", " ")} → ${b.status.replace("_", " ")}`);
        logs.forEach((l) => log(id, me.id, "step", l));
        q("UPDATE clients SET data = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(data), now(), id);
        return json(200, { ok: true, updated_at: now() });
      }
      if (m[2] === "notes" && method === "POST") {
        const b = await body(req), text = str(b.text, 5000); if (!text) throw bad("Write a note first.");
        log(id, me.id, "note", text); q("UPDATE clients SET updated_at = ? WHERE id = ?").run(now(), id);
        return json(201, { ok: true });
      }
    }
    if ((m = p.match(/^\/api\/files\/(\d+)$/))) {
      const f = q("SELECT * FROM files WHERE id = ?").get(Number(m[1])); if (!f) throw new HttpError(404, "Not found.");
      const full = path.join(uploads, String(f.client_id), f.stored);
      if (method === "GET") {
        if (!fs.existsSync(full)) throw new HttpError(404, "The file is missing from the server.");
        res.writeHead(200, { "Content-Type": f.mime, "Content-Length": f.size, "Content-Disposition": `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
          "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox" });
        return res.end(fs.readFileSync(full));
      }
      if (method === "DELETE") {
        q("DELETE FROM files WHERE id = ?").run(f.id); try { fs.unlinkSync(full); } catch {}
        log(f.client_id, me.id, "step", `Deleted file “${f.name}”`); return json(200, { ok: true });
      }
    }
    throw new HttpError(404, "Not found.");
  }

  /* ---------- static ---------- */
  const PORTAL_CSP = "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
  function file(res, rel, extra = {}) {
    const full = path.join(root, rel);
    if (!full.startsWith(root) || !fs.existsSync(full)) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(full)] || "application/octet-stream", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", ...extra });
    res.end(fs.readFileSync(full));
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost"), p = url.pathname;
      if (p.startsWith("/api/")) return await api(req, res, url);
      if (p === "/") return file(res, "public/portal.html", { "Content-Security-Policy": PORTAL_CSP, "Cache-Control": "no-store", "X-Frame-Options": "DENY" });
      if (p === "/guide") return file(res, "guide.html", { "X-Frame-Options": "DENY" });
      if (/^\/(portal\.(js|css))$/.test(p)) return file(res, "public" + p, { "Cache-Control": "no-cache" });
      if (/^\/assets\/[\w-]+\.svg$/.test(p)) return file(res, "public" + p, { "Cache-Control": "public, max-age=86400" });
      res.writeHead(404, { "Content-Type": "text/plain" }); res.end("Not found");
    } catch (e) {
      const code = e instanceof HttpError ? e.code : 500;
      if (code === 500) console.error(e);
      res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: code === 500 ? "Something went wrong." : e.message }));
    }
  });
}
export { hashPassword, passwordProblem };
