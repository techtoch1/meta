import test from "node:test";
import assert from "node:assert/strict";
import { createApp, hashPassword } from "../server/app.js";
import { openDb } from "../server/db.js";
const open = []; const stop = (s) => { s.closeAllConnections(); s.close(); };
test.after(() => open.forEach(stop));

async function call(base, method, path, body, cookie) {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", "X-Requested-With": "aligned", ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json, cookie: (r.headers.get("set-cookie") || "").split(";")[0] };
}

// The app needs a first admin. Tests insert one directly through a temp file database.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
async function boot() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "portal-")), "t.db");
  const db = openDb(file);
  db.prepare("INSERT INTO users (email,name,role,pw_hash,created_at) VALUES (?,?,?,?,?)").run("boss@x.com", "Boss", "admin", await hashPassword("correct-horse-1"), new Date().toISOString());
  const server = createApp({ dbPath: file }); open.push(server); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

test("login required, wrong password rejected, right password works", async () => {
  const { server, base } = await boot();
  assert.equal((await call(base, "GET", "/api/clients")).status, 401);
  assert.equal((await call(base, "POST", "/api/login", { email: "boss@x.com", password: "nope-nope-nope" })).status, 401);
  const ok = await call(base, "POST", "/api/login", { email: "BOSS@x.com", password: "correct-horse-1" });
  assert.equal(ok.status, 200); assert.ok(ok.cookie.startsWith("sid="));
  assert.equal((await call(base, "GET", "/api/me", null, ok.cookie)).json.user.role, "admin");
  stop(server);
});

test("state-changing calls need the CSRF header", async () => {
  const { server, base } = await boot();
  const r = await fetch(base + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  assert.equal(r.status, 403); stop(server);
});

test("login is throttled after repeated failures", async () => {
  const { server, base } = await boot(); let last;
  for (let i = 0; i < 7; i++) last = await call(base, "POST", "/api/login", { email: "boss@x.com", password: "wrong-wrong-1" });
  assert.equal(last.status, 429); stop(server);
});

test("admin creates a member; member cannot manage team; deactivation ends access", async () => {
  const { server, base } = await boot();
  const admin = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  assert.equal((await call(base, "POST", "/api/users", { email: "a@x.com", name: "A", role: "member", password: "short" }, admin)).status, 400);
  const created = await call(base, "POST", "/api/users", { email: "a@x.com", name: "Amal", role: "member", password: "longenough-1" }, admin);
  assert.equal(created.status, 201);
  const member = (await call(base, "POST", "/api/login", { email: "a@x.com", password: "longenough-1" })).cookie;
  assert.equal((await call(base, "GET", "/api/users", null, member)).status, 403);
  assert.equal((await call(base, "GET", "/api/clients", null, member)).status, 200);
  await call(base, "PATCH", `/api/users/${created.json.user.id}`, { active: false }, admin);
  assert.equal((await call(base, "GET", "/api/clients", null, member)).status, 401);
  const self = (await call(base, "GET", "/api/me", null, admin)).json.user.id;
  assert.equal((await call(base, "PATCH", `/api/users/${self}`, { active: false }, admin)).status, 400);
  stop(server);
});

test("client lifecycle: create, edit, sections, status log, notes, search, archive", async () => {
  const { server, base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  assert.equal((await call(base, "POST", "/api/clients", { name: " " }, c)).status, 400);
  const made = await call(base, "POST", "/api/clients", { name: "Acme Trading", contact_name: "Rita" }, c);
  const id = made.json.client.id; assert.equal(made.status, 201);
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/verify`, { status: "bogus" }, c)).status, 400);
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/hack`, {}, c)).status, 404);
  await call(base, "PUT", `/api/clients/${id}/data/verify`, { status: "submitted", details: { name: "Acme" } }, c);
  await call(base, "PUT", `/api/clients/${id}/data/health`, { answers: { 0: "n", 1: "y", 2: "n" } }, c);
  await call(base, "POST", `/api/clients/${id}/notes`, { text: "Called Rita" }, c);
  const got = (await call(base, "GET", `/api/clients/${id}`, null, c)).json;
  assert.equal(got.client.verify_status, "submitted"); assert.equal(got.client.health_issues, 2);
  assert.equal(got.data.verify.details.name, "Acme");
  assert.ok(got.activity.some((a) => a.kind === "status" && a.text.includes("submitted")));
  assert.ok(got.activity.some((a) => a.kind === "note" && a.user === "Boss"));
  assert.equal((await call(base, "GET", "/api/clients?q=acme", null, c)).json.clients.length, 1);
  assert.equal((await call(base, "GET", "/api/clients?q=zzz", null, c)).json.clients.length, 0);
  await call(base, "PATCH", `/api/clients/${id}`, { archived: true }, c);
  assert.equal((await call(base, "GET", "/api/clients", null, c)).json.clients.length, 0);
  assert.equal((await call(base, "GET", "/api/clients?archived=1", null, c)).json.clients.length, 1);
  stop(server);
});

test("step changes are written to the history and not stored in the data", async () => {
  const { server, base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const id = (await call(base, "POST", "/api/clients", { name: "Acme" }, c)).json.client.id;
  await call(base, "PUT", `/api/clients/${id}/data/access`, { status: "investigating", steps: { 0: "active" }, _log: ["Access recovery, step 1: started", "x".repeat(500)] }, c);
  const got = (await call(base, "GET", `/api/clients/${id}`, null, c)).json;
  assert.equal(got.data.access._log, undefined);
  assert.equal(got.data.access.steps[0], "active");
  const steps = got.activity.filter((a) => a.kind === "step");
  assert.equal(steps.length, 2); assert.ok(steps.every((a) => a.text.length <= 240));
  stop(server);
});

test("static pages and security headers", async () => {
  const { server, base } = await boot();
  const r = await fetch(base + "/"); assert.equal(r.status, 200);
  assert.match(r.headers.get("content-security-policy") || "", /script-src 'self'/);
  assert.equal((await fetch(base + "/guide")).status, 200);
  assert.equal((await fetch(base + "/..%2fserver%2fapp.js")).status, 404);
  assert.equal((await fetch(base + "/server/app.js")).status, 404);
  stop(server);
});
