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
const SECTIONS = ["profile", "access", "verify", "whatsapp", "wname", "hader", "health", "client"];
const DOCS = { access: ["id", "reg", "bill", "mail", "auth", "note"], verify: ["vreg", "vbill", "vphone", "vsite", "vmail"], whatsapp: ["wname", "wopt", "wlogo"], wname: ["nproof"] };
const DOC_LABEL = { id: "ID", reg: "Commercial registration", bill: "Utility bill", mail: "Work email", auth: "Proof of authority", note: "Statement about the former admin", vreg: "Commercial registration", vbill: "Utility bill or bank statement", vphone: "Business phone", vsite: "Website", vmail: "Work email", wname: "Evidence of the display name", wopt: "Opt-in proof", wlogo: "Profile photo", nproof: "Evidence of the display name" };
const TRACKS = ["access", "verify", "whatsapp", "wname", "hader", "health"];
const TRACK_NAME = { access: "Access recovery", verify: "Verification", whatsapp: "WhatsApp API", wname: "WhatsApp name verification", hader: "Hader onboarding prerequisites", health: "Health check" };
const normProcs = (v) => (Array.isArray(v) ? TRACKS.filter((t) => v.includes(t)) : []);
const parseProcs = (c) => { try { return c.procedures ? JSON.parse(c.procedures) : null; } catch { return null; } };
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };
const now = () => new Date().toISOString();
const VERSION = crypto.createHash("sha1").update(["portal.js", "portal.css", "client.js", "client.css"].map((f) => { try { return fs.readFileSync(path.join(root, "public", f)); } catch { return ""; } }).join("|")).digest("hex").slice(0, 12);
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

  function assignee(c) { const u = c.assigned_to ? q("SELECT name, active FROM users WHERE id = ?").get(c.assigned_to) : null; return u ? { name: u.name, active: !!u.active } : { name: "", active: true }; }
  function pickAssignee(v, me) { // undefined -> the person creating; null -> nobody; otherwise an active team member
    if (v === undefined) return me.id; if (v === null || v === "") return null;
    const id = Number(v); if (!Number.isInteger(id) || !q("SELECT 1 FROM users WHERE id = ? AND active = 1").get(id)) throw bad("Choose an active team member."); return id;
  }
  const holdingOf = (c) => (c.holding_id ? q("SELECT * FROM holdings WHERE id = ?").get(c.holding_id) : null);
  function pickHolding(v) {
    if (v === undefined || v === null || v === "") return null;
    const id = Number(v); if (!Number.isInteger(id) || !q("SELECT 1 FROM holdings WHERE id = ?").get(id)) throw bad("That holding doesn’t exist."); return id;
  }
  function holdingRow(h) {
    return { id: h.id, name: h.name, contact_name: h.contact_name, contact_role: h.contact_role, phone: h.phone, email: h.email, notes: h.notes, created_at: h.created_at, updated_at: h.updated_at,
      businesses: q("SELECT COUNT(*) AS n FROM clients WHERE holding_id = ? AND archived = 0").get(h.id).n };
  }
  function clientRow(c) {
    const h = holdingOf(c) || {};
    const data = JSON.parse(c.data || "{}");
    const answers = (data.health && data.health.answers) || {};
    return {
      id: c.id, holding_id: c.holding_id || null, holding_name: h.name || "", contact_name_eff: c.contact_name || h.contact_name || "", contact_role_eff: c.contact_role || h.contact_role || "", phone_eff: c.phone || h.phone || "", email_eff: c.email || h.email || "", procedures: parseProcs(c), assigned_to: c.assigned_to || null, assigned_name: assignee(c).name, assigned_active: assignee(c).active, name: c.name, contact_name: c.contact_name, contact_role: c.contact_role, phone: c.phone, whatsapp_number: c.whatsapp_number || "", email: c.email, country: c.country,
      review_date: c.review_date, notes: c.notes, archived: !!c.archived, created_at: c.created_at, updated_at: c.updated_at,
      access_status: (data.access && data.access.status) || "none", whatsapp_status: (data.whatsapp && data.whatsapp.status) || "not_started", wa_name_status: (data.whatsapp && data.whatsapp.dnstatus) || "none", wname_status: (data.wname && data.wname.status) || "none", hader_status: (data.hader && data.hader.status) || "not_started", verify_status: (data.verify && data.verify.status) || "not_started",
      client_update: !!(data.client && data.client.submitted && (!data.client.acked || data.client.acked < data.client.submitted)), share_active: !!(c.share_token && (!c.share_expires || c.share_expires > now())),
      health_issues: Object.values(answers).filter((a) => a === "n").length, health_answered: Object.values(answers).filter(Boolean).length,
    };
  }

  /* ---------- API ---------- */
  async function saveUpload(req, id, doc, rawName, label, who) { // who: { userId, byClient }
    const name = safeName(rawName), ext = (name.split(".").pop() || "").toLowerCase(), type = FILE_TYPES[ext];
    if (!type) throw bad("That file type isn’t allowed. Use PDF, JPG, PNG, WEBP, HEIC, DOCX or XLSX.");
    if (q("SELECT COUNT(*) AS n FROM files WHERE client_id = ?").get(id).n >= 200) throw bad("This client has reached the limit of 200 files.");
    const buf = await rawBody(req, maxFileBytes);
    if (!buf.length) throw bad("That file is empty.");
    if (!type[1](buf)) throw bad("The file’s contents don’t match its type (." + ext + "). Check it opens correctly and try again.");
    const stored = crypto.randomBytes(24).toString("hex"); fs.mkdirSync(path.join(uploads, String(id)), { recursive: true });
    fs.writeFileSync(path.join(uploads, String(id), stored), buf, { mode: 0o600 });
    const r = q("INSERT INTO files (client_id,doc,name,mime,size,stored,user_id,at,by_client) VALUES (?,?,?,?,?,?,?,?,?)").run(id, doc, name, type[0], buf.length, stored, who.userId, now(), who.byClient ? 1 : 0);
    log(id, who.userId, "step", `${who.byClient ? "Client uploaded" : "Uploaded"} “${name}”${label ? " for " + label : ""}`); q("UPDATE clients SET updated_at = ? WHERE id = ?").run(now(), id);
    return { id: Number(r.lastInsertRowid), doc, name, size: buf.length };
  }
  const setIn = (o, key, v) => { const ps = key.split("."); let x = o; for (let i = 0; i < ps.length - 1; i++) { if (x[ps[i]] == null || typeof x[ps[i]] !== "object") x[ps[i]] = {}; x = x[ps[i]]; } x[ps[ps.length - 1]] = v; };
  const hits = new Map(); // public API throttle: ip -> {n, reset}
  function throttle(req, kind, max, windowMs) {
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress).split(",")[0].trim(), k = kind + "|" + ip, h = hits.get(k);
    if (!h || h.reset < Date.now()) { hits.set(k, { n: 1, reset: Date.now() + windowMs }); return; }
    if (++h.n > max) throw new HttpError(429, "Too many requests. Please wait a moment and try again.");
  }
  function logOnce(id, text, minutes) {
    const last = q("SELECT at FROM activity WHERE client_id = ? AND text = ? ORDER BY id DESC LIMIT 1").get(id, text);
    if (!last || Date.now() - Date.parse(last.at) > minutes * 60000) log(id, null, "step", text);
  }
  const SET_RULES = [
    [/^access\.(page|contact)$/, (v) => (typeof v === "string" ? str(v, 300) : null)],
    [/^access\.who$/, (v) => (["", "former", "agency", "developer", "family"].includes(v) ? v : null)],
    [/^verify\.details\.(name|addr|phone|site|mail)$/, (v) => (typeof v === "string" ? str(v, 300) : null)],
    [/^access\.docs\.(id|reg|bill|mail|auth|note)$/, (v) => (["need", "requested", "have"].includes(v) ? v : null)],
    [/^verify\.docs\.(vreg|vbill|vphone|vsite|vmail)$/, (v) => (["need", "requested", "have"].includes(v) ? v : null)],
    [/^whatsapp\.(display|legal|site|number)$/, (v) => (typeof v === "string" ? str(v, 300) : null)],
    [/^wname\.(display|legal|site|number)$/, (v) => (typeof v === "string" ? str(v, 300) : null)],
    [/^hader\.(portfolio|wa)$/, (v) => (typeof v === "string" ? str(v, 300) : null)],
    [/^client\.steps\.hader\.[0-3]$/, (v) => (typeof v === "boolean" ? v : null)],
    [/^wname\.docs\.nproof$/, (v) => (["need", "requested", "have"].includes(v) ? v : null)],
    [/^client\.steps\.wname\.[0-5]$/, (v) => (typeof v === "boolean" ? v : null)],
    [/^whatsapp\.docs\.(wname|wopt|wlogo)$/, (v) => (["need", "requested", "have"].includes(v) ? v : null)],
    [/^client\.steps\.whatsapp\.[0-9]$/, (v) => (typeof v === "boolean" ? v : null)],
    [/^health\.answers\.[0-5]$/, (v) => (["y", "n", "u"].includes(v) ? v : null)],
    [/^health\.notes\.[0-5]$/, (v) => (typeof v === "string" ? str(v, 500) : null)],
    [/^client\.steps\.access\.[0-7]$/, (v) => (typeof v === "boolean" ? v : null)],
    [/^client\.steps\.verify\.[0-4]$/, (v) => (typeof v === "boolean" ? v : null)],
  ];
  function shareClient(token) {
    if (typeof token !== "string" || !/^[\w-]{30,64}$/.test(token)) return null;
    const c = q("SELECT * FROM clients WHERE share_token = ? AND archived = 0").get(token); return c || null;
  }
  async function publicApi(req, res, url) {
    const json = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" }); res.end(JSON.stringify(obj)); };
    throttle(req, "pub", 600, 60000);
    if (req.method !== "GET" && req.headers["x-requested-with"] !== "aligned") throw new HttpError(403, "Forbidden.");
    const m = url.pathname.match(/^\/api\/public\/([\w-]+)(?:\/(save|submit|files(?:\/(\d+))?))?$/); if (!m) throw new HttpError(404, "Not found.");
    const c = shareClient(m[1]);
    if (!c) { throttle(req, "bad", 20, 600000); throw new HttpError(404, "This link isn’t valid. Ask Aligned for a new one."); }
    if (c.share_expires && c.share_expires < now()) throw new HttpError(410, "This link has expired. Ask Aligned for a new one.");
    const id = c.id, data = JSON.parse(c.data), method = req.method;
    const files = () => q("SELECT id,doc,name,size,at FROM files WHERE client_id = ? AND by_client = 1 ORDER BY id").all(id);
    if (!m[2] && method === "GET") {
      if (!c.share_seen || Date.now() - Date.parse(c.share_seen) > 60000) q("UPDATE clients SET share_seen = ? WHERE id = ?").run(now(), id);
      const a = data.access || {}, v = data.verify || {}, h = data.health || {}, cl = data.client || {}, w = data.whatsapp || {}, wn = data.wname || {}, hd = data.hader || {};
      return json(200, { client: { name: c.name, contact: c.contact_name }, tracks: JSON.parse(c.share_tracks || JSON.stringify(TRACKS)).filter((t) => (parseProcs(c) || TRACKS).includes(t)), expires: c.share_expires,
        access: { steps: a.steps || {}, who: a.who || "", contact: a.contact || "", page: a.page || "", docs: a.docs || {} },
        verify: { steps: v.steps || {}, details: v.details || {}, docs: v.docs || {} },
        hader: { steps: hd.steps || {}, portfolio: hd.portfolio || "", wa: hd.wa || "", status: hd.status || "not_started" },
        wname: { steps: wn.steps || {}, docs: wn.docs || {}, display: wn.display || "", legal: wn.legal || "", site: wn.site || "", number: wn.number || c.whatsapp_number || "", status: wn.status || "none" },
        whatsapp: { steps: w.steps || {}, docs: w.docs || {}, display: w.display || "", legal: w.legal || "", site: w.site || "", number: w.number || c.whatsapp_number || "", dnstatus: w.dnstatus || "none" }, health: { answers: h.answers || {}, notes: h.notes || {} },
        input: { steps: cl.steps || {}, submitted: cl.submitted || null }, files: files() });
    }
    if (m[2] === "save" && method === "POST") {
      const b = await body(req), set = b.set && typeof b.set === "object" ? b.set : {}, keys = Object.keys(set).slice(0, 40);
      for (const k of keys) { const r = SET_RULES.find((x) => x[0].test(k)); if (!r || r[1](set[k]) === null) throw bad("That change isn’t allowed."); }
      keys.forEach((k) => { const r = SET_RULES.find((x) => x[0].test(k)); setIn(data, k, r[1](set[k])); });
      keys.filter((k) => /^client\.steps\./.test(k)).forEach((k) => { const [, , tr, i] = k.split("."); logOnce(id, `Client ${set[k] ? "ticked" : "unticked"} ${tr === "access" ? "access recovery" : "verification"} step ${Number(i) + 1}`, 5); });
      if (keys.some((k) => !/^client\.steps\./.test(k))) logOnce(id, "Client updated their details", 30);
      q("UPDATE clients SET data = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(data), now(), id);
      return json(200, { ok: true });
    }
    if (m[2] === "submit" && method === "POST") {
      data.client = data.client || {}; data.client.submitted = now(); delete data.client.acked;
      q("UPDATE clients SET data = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(data), now(), id);
      log(id, null, "step", "Client sent their update"); return json(200, { ok: true, submitted: data.client.submitted });
    }
    if (m[2] === "files" && method === "POST") {
      const doc = url.searchParams.get("doc") || "", mm = doc.match(/^(access|verify|whatsapp|wname):(\w+)$/);
      if (!mm || !DOCS[mm[1]].includes(mm[2])) throw bad("Unknown document.");
      const f = await saveUpload(req, id, doc, url.searchParams.get("name"), DOC_LABEL[mm[2]], { userId: null, byClient: true });
      const fresh = JSON.parse(q("SELECT data FROM clients WHERE id = ?").get(id).data); fresh[mm[1]] = fresh[mm[1]] || {}; fresh[mm[1]].docs = fresh[mm[1]].docs || {}; fresh[mm[1]].docs[mm[2]] = "have";
      q("UPDATE clients SET data = ? WHERE id = ?").run(JSON.stringify(fresh), id);
      return json(201, { file: f });
    }
    if (m[3] && (method === "GET" || method === "DELETE")) {
      const f = q("SELECT * FROM files WHERE id = ? AND client_id = ? AND by_client = 1").get(Number(m[3]), id); if (!f) throw new HttpError(404, "Not found.");
      const full = path.join(uploads, String(id), f.stored);
      if (method === "DELETE") { q("DELETE FROM files WHERE id = ?").run(f.id); try { fs.unlinkSync(full); } catch {} log(id, null, "step", `Client deleted file “${f.name}”`); return json(200, { ok: true }); }
      if (!fs.existsSync(full)) throw new HttpError(404, "Not found.");
      res.writeHead(200, { "Content-Type": f.mime, "Content-Length": f.size, "Content-Disposition": `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(f.name)}`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox", "Referrer-Policy": "no-referrer" });
      return res.end(fs.readFileSync(full));
    }
    throw new HttpError(404, "Not found.");
  }

  async function api(req, res, url) {
    if (url.pathname.startsWith("/api/public/")) return publicApi(req, res, url);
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

    if (p === "/api/clients/bulk-assign" && method === "POST") {
      const b = await body(req);
      const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500) : [];
      if (!ids.length) throw bad("Select at least one client.");
      if (b.assigned_to === undefined) throw bad("Choose who to assign them to.");
      const owner = pickAssignee(b.assigned_to, me), ownerName = owner ? q("SELECT name FROM users WHERE id = ?").get(owner).name : "";
      let changed = 0, unchanged = 0, missing = 0;
      db.exec("BEGIN");
      try {
        for (const id of ids) {
          const c = q("SELECT id, assigned_to FROM clients WHERE id = ?").get(id);
          if (!c) { missing++; continue; }
          if ((c.assigned_to || null) === owner) { unchanged++; continue; }
          q("UPDATE clients SET assigned_to = ?, updated_at = ? WHERE id = ?").run(owner, now(), id);
          log(id, me.id, "event", owner ? "Assigned to " + ownerName : "Unassigned"); changed++;
        }
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      return json(200, { changed, unchanged, missing });
    }
    if (p === "/api/clients/bulk-delete" && method === "POST") {
      admin(); const b = await body(req);
      const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(Number).filter((x) => Number.isInteger(x) && x > 0))].slice(0, 200) : [];
      if (!ids.length) throw bad("Select at least one business.");
      const names = []; let deleted = 0;
      for (const id of ids) {
        const c = q("SELECT id, name FROM clients WHERE id = ?").get(id); if (!c) continue;
        for (const f of q("SELECT stored FROM files WHERE client_id = ?").all(id)) { try { fs.unlinkSync(path.join(uploads, String(id), f.stored)); } catch {} }
        try { fs.rmdirSync(path.join(uploads, String(id))); } catch {}
        db.exec("BEGIN");
        try { q("DELETE FROM files WHERE client_id = ?").run(id); q("DELETE FROM activity WHERE client_id = ?").run(id); q("DELETE FROM clients WHERE id = ?").run(id); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
        names.push(c.name); deleted++;
      }
      return json(200, { deleted, names });
    }
    if (p === "/api/clients/bulk-holding" && method === "POST") {
      const b = await body(req);
      const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500) : [];
      if (!ids.length) throw bad("Select at least one business.");
      if (b.holding_id === undefined) throw bad("Choose a holding.");
      const hid = pickHolding(b.holding_id), hname = hid ? q("SELECT name FROM holdings WHERE id = ?").get(hid).name : "";
      let changed = 0, unchanged = 0, missing = 0;
      db.exec("BEGIN");
      try {
        for (const id of ids) {
          const c = q("SELECT id, holding_id FROM clients WHERE id = ?").get(id);
          if (!c) { missing++; continue; }
          if ((c.holding_id || null) === hid) { unchanged++; continue; }
          q("UPDATE clients SET holding_id = ?, updated_at = ? WHERE id = ?").run(hid, now(), id);
          log(id, me.id, "event", hid ? "Added to holding " + hname : "Removed from holding"); changed++;
        }
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      return json(200, { changed, unchanged, missing });
    }
    if (p === "/api/holdings" && method === "GET") return json(200, { holdings: q("SELECT * FROM holdings ORDER BY name COLLATE NOCASE").all().map(holdingRow) });
    if (p === "/api/holdings" && method === "POST") {
      const b = await body(req), name = str(b.name, 200); if (!name) throw bad("Enter the holding’s name.");
      if (q("SELECT 1 FROM holdings WHERE lower(name) = lower(?)").get(name)) throw bad("A holding with that name already exists.");
      const t = now(), r = q("INSERT INTO holdings (name,contact_name,contact_role,phone,email,notes,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)")
        .run(name, str(b.contact_name, 200), str(b.contact_role, 200), str(b.phone, 100), str(b.email, 200), str(b.notes, 5000), me.id, t, t);
      return json(201, { holding: holdingRow(q("SELECT * FROM holdings WHERE id = ?").get(r.lastInsertRowid)) });
    }
    if ((m = p.match(/^\/api\/holdings\/(\d+)$/))) {
      const id = Number(m[1]), h = q("SELECT * FROM holdings WHERE id = ?").get(id); if (!h) throw new HttpError(404, "Not found.");
      if (method === "GET") return json(200, { holding: holdingRow(h), businesses: q("SELECT * FROM clients WHERE holding_id = ? AND archived = 0 ORDER BY name COLLATE NOCASE").all(id).map(clientRow) });
      if (method === "PATCH") {
        const b = await body(req), f = (k, max) => (b[k] !== undefined ? str(b[k], max) : h[k]), name = f("name", 200); if (!name) throw bad("The holding’s name can’t be empty.");
        if (q("SELECT 1 FROM holdings WHERE lower(name) = lower(?) AND id != ?").get(name, id)) throw bad("A holding with that name already exists.");
        q("UPDATE holdings SET name=?,contact_name=?,contact_role=?,phone=?,email=?,notes=?,updated_at=? WHERE id=?").run(name, f("contact_name", 200), f("contact_role", 200), f("phone", 100), f("email", 200), f("notes", 5000), now(), id);
        return json(200, { holding: holdingRow(q("SELECT * FROM holdings WHERE id = ?").get(id)) });
      }
      if (method === "DELETE") {
        if (q("SELECT COUNT(*) AS n FROM clients WHERE holding_id = ?").get(id).n) throw bad("Move or remove its businesses first.");
        q("DELETE FROM holdings WHERE id = ?").run(id); return json(200, { ok: true });
      }
    }
    if (p === "/api/team" && method === "GET") return json(200, { users: q("SELECT id, name FROM users WHERE active = 1 ORDER BY name").all() });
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
      if (term) rows = rows.filter((c) => (c.name + " " + c.contact_name + " " + c.email + " " + c.phone + " " + (c.whatsapp_number || "")).toLowerCase().includes(term));
      return json(200, { clients: rows });
    }
    if (p === "/api/clients" && method === "POST") {
      const b = await body(req), name = str(b.name, 200); if (!name) throw bad("Enter the client’s business name.");
      const procs = normProcs(b.procedures); if (!procs.length) throw bad("Choose what this client needs: access recovery, verification, both, or a health check.");
      const owner = pickAssignee(b.assigned_to, me), holding = pickHolding(b.holding_id);
      const t = now(), r = q("INSERT INTO clients (name,contact_name,contact_role,phone,email,country,review_date,notes,created_by,created_at,updated_at,procedures,assigned_to,whatsapp_number,holding_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .run(name, str(b.contact_name, 200), str(b.contact_role, 200), str(b.phone, 100), str(b.email, 200), str(b.country, 100), str(b.review_date, 10), str(b.notes, 5000), me.id, t, t, JSON.stringify(procs), owner, str(b.whatsapp_number, 100), holding);
      log(r.lastInsertRowid, me.id, "event", "Client created for: " + procs.map((x) => TRACK_NAME[x]).join(", ") + (owner ? ". Assigned to " + q("SELECT name FROM users WHERE id = ?").get(owner).name : ""));
      return json(201, { client: clientRow(q("SELECT * FROM clients WHERE id = ?").get(r.lastInsertRowid)) });
    }
    if ((m = p.match(/^\/api\/clients\/(\d+)(?:\/(data\/(\w+)|notes|files|share))?$/))) {
      const id = Number(m[1]), c = q("SELECT * FROM clients WHERE id = ?").get(id); if (!c) throw new HttpError(404, "Not found.");
      if (m[2] === "files" && method === "POST") {
        const doc = url.searchParams.get("doc") || "";
        if (!/^(access|verify|whatsapp|wname):[a-z]{1,20}$/.test(doc)) throw bad("Unknown document.");
        return json(201, { file: await saveUpload(req, id, doc, url.searchParams.get("name"), str(url.searchParams.get("label"), 120), { userId: me.id, byClient: false }) });
      }
      if (!m[2] && method === "GET") {
        const act = q("SELECT a.id,a.at,a.kind,a.text,u.name AS user FROM activity a LEFT JOIN users u ON u.id = a.user_id WHERE a.client_id = ? ORDER BY a.id DESC LIMIT 200").all(id);
        const files = q("SELECT f.id,f.doc,f.name,f.size,f.at,f.by_client,u.name AS user FROM files f LEFT JOIN users u ON u.id = f.user_id WHERE f.client_id = ? ORDER BY f.id").all(id);
        const share = c.share_token ? { token: c.share_token, expires: c.share_expires, tracks: JSON.parse(c.share_tracks || JSON.stringify(TRACKS)), seen: c.share_seen } : null;
        return json(200, { client: clientRow(c), data: JSON.parse(c.data), activity: act, files, share });
      }
      if (m[2] === "share") {
      if (method === "DELETE") { q("UPDATE clients SET share_token = NULL, share_expires = NULL, share_seen = NULL WHERE id = ?").run(id); log(id, me.id, "event", "Client link turned off"); return json(200, { ok: true }); }
      if (method === "POST" || method === "PUT") {
        const b = await body(req), allowed = parseProcs(c) || TRACKS, tracks = (Array.isArray(b.tracks) ? TRACKS.filter((t) => b.tracks.includes(t)) : JSON.parse(c.share_tracks || JSON.stringify(allowed))).filter((t) => allowed.includes(t));
        if (!tracks.length) throw bad("Choose at least one section to share.");
        const days = [0, 7, 30, 90].includes(Number(b.days)) ? Number(b.days) : 30, exp = days ? new Date(Date.now() + days * 86400000).toISOString() : null;
        if (method === "POST" || !c.share_token) {
          const token = crypto.randomBytes(32).toString("base64url");
          q("UPDATE clients SET share_token = ?, share_expires = ?, share_tracks = ?, share_seen = NULL WHERE id = ?").run(token, exp, JSON.stringify(tracks), id);
          log(id, me.id, "event", c.share_token ? "Client link regenerated" : "Client link created");
        } else q("UPDATE clients SET share_tracks = ?" + (b.days !== undefined ? ", share_expires = ?" : "") + " WHERE id = ?").run(...[JSON.stringify(tracks)].concat(b.days !== undefined ? [exp] : []).concat([id]));
        const f = q("SELECT * FROM clients WHERE id = ?").get(id);
        return json(200, { share: { token: f.share_token, expires: f.share_expires, tracks: JSON.parse(f.share_tracks), seen: f.share_seen } });
      }
      throw new HttpError(404, "Not found.");
    }
    if (!m[2] && method === "PATCH") {
        const b = await body(req), f = (k, max) => (b[k] !== undefined ? str(b[k], max) : c[k]);
        const name = f("name", 200); if (!name) throw bad("The business name can’t be empty.");
        q("UPDATE clients SET name=?,contact_name=?,contact_role=?,phone=?,email=?,country=?,review_date=?,notes=?,archived=?,updated_at=?,whatsapp_number=? WHERE id=?")
          .run(name, f("contact_name", 200), f("contact_role", 200), f("phone", 100), f("email", 200), f("country", 100), f("review_date", 10), f("notes", 5000), b.archived === undefined ? c.archived : b.archived ? 1 : 0, now(), f("whatsapp_number", 100), id);
        if (b.assigned_to !== undefined) {
          const owner = pickAssignee(b.assigned_to, me);
          if (owner !== (c.assigned_to || null)) { q("UPDATE clients SET assigned_to = ? WHERE id = ?").run(owner, id); log(id, me.id, "event", owner ? "Assigned to " + q("SELECT name FROM users WHERE id = ?").get(owner).name : "Unassigned"); }
        }
        if (b.holding_id !== undefined) {
          const hid = pickHolding(b.holding_id);
          if (hid !== (c.holding_id || null)) { q("UPDATE clients SET holding_id = ? WHERE id = ?").run(hid, id); log(id, me.id, "event", hid ? "Added to holding " + q("SELECT name FROM holdings WHERE id = ?").get(hid).name : "Removed from holding"); }
        }
        if (b.procedures !== undefined) {
          const procs = normProcs(b.procedures); if (!procs.length) throw bad("Choose at least one procedure.");
          if (JSON.stringify(procs) !== JSON.stringify(parseProcs(c))) { q("UPDATE clients SET procedures = ? WHERE id = ?").run(JSON.stringify(procs), id); log(id, me.id, "event", "Procedures set to: " + procs.map((x) => TRACK_NAME[x]).join(", ")); }
        }
        if (b.archived !== undefined && !!b.archived !== !!c.archived) log(id, me.id, "event", b.archived ? "Client archived" : "Client restored");
        return json(200, { client: clientRow(q("SELECT * FROM clients WHERE id = ?").get(id)) });
      }
      if (m[3] && method === "PUT") {
        if (!SECTIONS.includes(m[3])) throw new HttpError(404, "Not found.");
        const b = await body(req), data = JSON.parse(c.data), before = data[m[3]] || {};
        const logs = Array.isArray(b._log) ? b._log.slice(0, 5).map((x) => str(x, 240)).filter(Boolean) : []; delete b._log;
        if (m[3] === "access" && b.status !== undefined && !ACCESS.includes(b.status)) throw bad("Unknown access status.");
        if (m[3] === "verify" && b.status !== undefined && !VERIFY.includes(b.status)) throw bad("Unknown verification status.");
        if (m[3] === "hader" && b.status !== undefined && !["not_started", "checking", "ready", "connected", "blocked"].includes(b.status)) throw bad("Unknown Hader onboarding status.");
        if (m[3] === "hader" && b.connection !== undefined && !["not_connected", "waiting", "connected", "problem"].includes(b.connection)) throw bad("Unknown connection status.");
        if (m[3] === "wname" && b.status !== undefined && !["none", "review", "approved", "rejected"].includes(b.status)) throw bad("Unknown display name status.");
        if (m[3] === "whatsapp") {
          if (b.status !== undefined && !["not_started", "preparing", "number", "review", "live", "problem"].includes(b.status)) throw bad("Unknown WhatsApp status.");
          if (b.dnstatus !== undefined && !["none", "review", "approved", "rejected"].includes(b.dnstatus)) throw bad("Unknown display name status.");
          if (b.quality !== undefined && !["", "green", "yellow", "red"].includes(b.quality)) throw bad("Unknown quality rating.");
        }
        data[m[3]] = b;
        const label = { access: ["Access status", {}], verify: ["Verification status", {}], whatsapp: ["WhatsApp status", {}], wname: ["Display name status", {}], hader: ["Hader onboarding status", {}] }[m[3]];
        if (label && b.status !== undefined && b.status !== before.status) log(id, me.id, "status", `${label[0]}: ${(before.status || (m[3] === "access" || m[3] === "wname" ? "none" : "not_started")).replace("_", " ")} → ${b.status.replace("_", " ")}`);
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
      res.setHeader("X-App-Version", VERSION);
      if (p.startsWith("/api/")) return await api(req, res, url);
      if (p === "/") return file(res, "public/portal.html", { "Content-Security-Policy": PORTAL_CSP, "Cache-Control": "no-store", "X-Frame-Options": "DENY" });
      if (/^\/c\/[\w-]+$/.test(p)) return file(res, "public/client.html", { "Content-Security-Policy": PORTAL_CSP, "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" });
      if (/^\/report\/\d+$/.test(p)) return file(res, "public/report.html", { "Content-Security-Policy": PORTAL_CSP, "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" });
      if (p === "/guide") return file(res, "guide.html", { "X-Frame-Options": "DENY" });
      if (/^\/((portal|client|report)\.(js|css)|report-boot\.js|namecheck\.js)$/.test(p)) return file(res, "public" + p, { "Cache-Control": "no-cache" });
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
