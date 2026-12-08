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
async function boot(opts = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "portal-")), "t.db");
  const db = openDb(file);
  db.prepare("INSERT INTO users (email,name,role,pw_hash,created_at) VALUES (?,?,?,?,?)").run("boss@x.com", "Boss", "admin", await hashPassword("correct-horse-1"), new Date().toISOString());
  const server = createApp({ dbPath: file, ...opts }); open.push(server); await new Promise((r) => server.listen(0, "127.0.0.1", r));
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
  const made = await call(base, "POST", "/api/clients", { name: "Acme Trading", contact_name: "Rita", procedures: ["access", "verify", "health"] }, c);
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
  const id = (await call(base, "POST", "/api/clients", { name: "Acme", procedures: ["access", "verify", "health"] }, c)).json.client.id;
  await call(base, "PUT", `/api/clients/${id}/data/access`, { status: "investigating", steps: { 0: "active" }, _log: ["Access recovery, step 1: started", "x".repeat(500)] }, c);
  const got = (await call(base, "GET", `/api/clients/${id}`, null, c)).json;
  assert.equal(got.data.access._log, undefined);
  assert.equal(got.data.access.steps[0], "active");
  const steps = got.activity.filter((a) => a.kind === "step");
  assert.equal(steps.length, 2); assert.ok(steps.every((a) => a.text.length <= 240));
  stop(server);
});

async function upload(base, id, name, bytes, cookie, doc = "access:reg") {
  const r = await fetch(`${base}/api/clients/${id}/files?doc=${doc}&name=${encodeURIComponent(name)}&label=Commercial%20registration`, { method: "POST", headers: { "X-Requested-With": "aligned", "Content-Type": "application/octet-stream", Cookie: cookie }, body: bytes });
  return { status: r.status, json: await r.json() };
}
test("file uploads: store, list, download, validate, delete", async () => {
  const { server, base } = await boot({ maxFileBytes: 1000 });
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const id = (await call(base, "POST", "/api/clients", { name: "Acme", procedures: ["access", "verify", "health"] }, c)).json.client.id;
  const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(100, 1)]);
  const up = await upload(base, id, "Registration ../x.pdf", pdf, c); assert.equal(up.status, 201);
  assert.equal((await upload(base, id, "run.exe", pdf, c)).status, 400);                       // type not allowed
  assert.equal((await upload(base, id, "fake.pdf", Buffer.from("not a pdf at all"), c)).status, 400); // wrong contents
  assert.equal((await upload(base, id, "big.pdf", Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(2000)]), c)).status, 413);
  assert.equal((await upload(base, id, "x.pdf", pdf, c, "evil/../x")).status, 400);
  const noHeader = await fetch(`${base}/api/clients/${id}/files?doc=access:reg&name=a.pdf`, { method: "POST", headers: { Cookie: c }, body: pdf }); assert.equal(noHeader.status, 403);
  assert.equal((await fetch(`${base}/api/clients/${id}/files?doc=access:reg&name=a.pdf`, { method: "POST", headers: { "X-Requested-With": "aligned" }, body: pdf })).status, 401);
  const got = (await call(base, "GET", `/api/clients/${id}`, null, c)).json;
  assert.equal(got.files.length, 1); assert.equal(got.files[0].doc, "access:reg"); assert.ok(!got.files[0].name.includes("/"));
  assert.ok(got.activity.some((a) => a.text.includes("Uploaded") && a.text.includes("Commercial registration")));
  const dl = await fetch(`${base}/api/files/${got.files[0].id}`, { headers: { Cookie: c } });
  assert.equal(dl.status, 200); assert.match(dl.headers.get("content-disposition"), /^attachment/); assert.equal(dl.headers.get("x-content-type-options"), "nosniff");
  assert.ok(Buffer.from(await dl.arrayBuffer()).equals(pdf));
  assert.equal((await fetch(`${base}/api/files/${got.files[0].id}`)).status, 401);
  assert.equal((await call(base, "DELETE", `/api/files/${got.files[0].id}`, null, c)).status, 200);
  assert.equal((await call(base, "GET", `/api/clients/${id}`, null, c)).json.files.length, 0);
  assert.equal((await fetch(`${base}/api/files/${got.files[0].id}`, { headers: { Cookie: c } })).status, 404);
});

test("static pages and security headers", async () => {
  const { server, base } = await boot();
  const r = await fetch(base + "/"); assert.equal(r.status, 200);
  assert.match(r.headers.get("content-security-policy") || "", /script-src 'self'/);
  assert.equal((await fetch(base + "/guide")).status, 200);
  const rep = await fetch(base + "/report/1"); assert.equal(rep.status, 200); assert.match(rep.headers.get("content-security-policy") || "", /script-src 'self'/);
  for (const f of ["report.js", "report.css", "report-boot.js", "namecheck.js"]) assert.equal((await fetch(base + "/" + f)).status, 200);
  assert.equal((await fetch(base + "/..%2fserver%2fapp.js")).status, 404);
  assert.equal((await fetch(base + "/server/app.js")).status, 404);
  stop(server);
});

async function pub(base, token, method, path, body, raw) {
  const r = await fetch(`${base}/api/public/${token}${path}`, { method, headers: { "X-Requested-With": "aligned", ...(raw ? { "Content-Type": "application/octet-stream" } : { "Content-Type": "application/json" }) }, body: raw || (body ? JSON.stringify(body) : undefined) });
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; } return { status: r.status, json, headers: r.headers };
}
test("client links: create, public view, whitelist, uploads, submit, expiry, revoke", async () => {
  const { server, base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const id = (await call(base, "POST", "/api/clients", { name: "Acme", contact_name: "Rita", procedures: ["access", "verify", "health"] }, c)).json.client.id;
  const other = (await call(base, "POST", "/api/clients", { name: "Other Co", procedures: ["verify"] }, c)).json.client.id;
  assert.equal((await call(base, "POST", `/api/clients/${id}/share`, { tracks: [] }, c)).status, 400);
  const sh = (await call(base, "POST", `/api/clients/${id}/share`, { tracks: ["verify", "health"], days: 7 }, c)).json.share;
  assert.ok(sh.token.length >= 40); assert.deepEqual(sh.tracks, ["verify", "health"]);
  await call(base, "PUT", `/api/clients/${id}/data/access`, { status: "claim", notes: "SECRET INTERNAL", tickets: [{ case: "999" }], steps: { 2: "done" } }, c);
  const seen = await pub(base, sh.token, "GET", "");
  assert.equal(seen.status, 200); assert.equal(seen.json.client.name, "Acme"); assert.equal(seen.headers.get("referrer-policy"), "no-referrer");
  assert.ok(!JSON.stringify(seen.json).includes("SECRET INTERNAL")); assert.ok(!JSON.stringify(seen.json).includes("999")); assert.equal(seen.json.access.steps[2], "done");
  // whitelist
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "access.status": "recovered" } })).status, 400);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "__proto__.x": "1" } })).status, 400);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "verify.docs.id": "have" } })).status, 400);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "verify.details.name": "Acme SAL", "client.steps.verify.0": true, "health.answers.2": "n" } })).status, 200);
  assert.equal((await pub(base, sh.token, "GET", "")).json.verify.details.name, "Acme SAL");
  // upload
  const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(50, 2)]);
  assert.equal((await pub(base, sh.token, "POST", "/files?doc=verify:vreg&name=reg.pdf", null, pdf)).status, 201);
  assert.equal((await pub(base, sh.token, "POST", "/files?doc=verify:nope&name=reg.pdf", null, pdf)).status, 400);
  const view = (await pub(base, sh.token, "GET", "")).json; assert.equal(view.files.length, 1); assert.equal(view.verify.docs.vreg, "have");
  assert.equal((await pub(base, sh.token, "GET", `/files/${view.files[0].id}`)).status, 200);
  // a team-uploaded file is not visible to the client
  const tf = (await upload(base, id, "team.pdf", pdf, c)).json.file;
  assert.equal((await pub(base, sh.token, "GET", `/files/${tf.id}`)).status, 404);
  // submit shows on the team side
  await pub(base, sh.token, "POST", "/submit");
  let list = (await call(base, "GET", "/api/clients", null, c)).json.clients;
  assert.equal(list.find((x) => x.id === id).client_update, true); assert.equal(list.find((x) => x.id === other).client_update, false);
  const got = (await call(base, "GET", `/api/clients/${id}`, null, c)).json;
  assert.ok(got.activity.some((a) => a.text === "Client sent their update")); assert.ok(got.activity.some((a) => a.text.startsWith("Client uploaded")));
  assert.equal(got.data.verify.details.name, "Acme SAL"); assert.equal(got.share.token, sh.token);
  await call(base, "PUT", `/api/clients/${id}/data/client`, { ...got.data.client, acked: new Date(Date.now() + 1000).toISOString() }, c);
  assert.equal((await call(base, "GET", "/api/clients", null, c)).json.clients.find((x) => x.id === id).client_update, false);
  // invalid / revoked
  assert.equal((await pub(base, "x".repeat(43), "GET", "")).status, 404);
  assert.equal((await call(base, "DELETE", `/api/clients/${id}/share`, null, c)).status, 200);
  assert.equal((await pub(base, sh.token, "GET", "")).status, 404);
  // expiry
  const sh2 = (await call(base, "POST", `/api/clients/${id}/share`, { days: 7 }, c)).json.share;
  assert.equal((await pub(base, sh2.token, "GET", "")).status, 200);
  // regenerate invalidates the old token
  const sh3 = (await call(base, "POST", `/api/clients/${id}/share`, { days: 30 }, c)).json.share;
  assert.equal((await pub(base, sh2.token, "GET", "")).status, 404); assert.equal((await pub(base, sh3.token, "GET", "")).status, 200);
  // the page itself is served for any token, with no-referrer
  const pg = await fetch(`${base}/c/${sh3.token}`); assert.equal(pg.status, 200); assert.equal(pg.headers.get("referrer-policy"), "no-referrer");
});

test("every response carries an app version so open pages can reload after a deploy", async () => {
  const { server, base } = await boot();
  const a = await fetch(base + "/"), b = await fetch(base + "/api/me");
  assert.match(a.headers.get("x-app-version") || "", /^[0-9a-f]{12}$/); assert.equal(a.headers.get("x-app-version"), b.headers.get("x-app-version"));
});

test("each client has a procedure chosen up front and only that is shared", async () => {
  const { server, base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  assert.equal((await call(base, "POST", "/api/clients", { name: "No choice" }, c)).status, 400);
  assert.equal((await call(base, "POST", "/api/clients", { name: "Bad", procedures: ["nope"] }, c)).status, 400);
  const made = await call(base, "POST", "/api/clients", { name: "Verify only", procedures: ["verify"] }, c);
  const id = made.json.client.id; assert.deepEqual(made.json.client.procedures, ["verify"]);
  // a link for a verification-only client can't include access recovery
  assert.equal((await call(base, "POST", `/api/clients/${id}/share`, { tracks: ["access"] }, c)).status, 400);
  const sh = (await call(base, "POST", `/api/clients/${id}/share`, { tracks: ["access", "verify"] }, c)).json.share;
  assert.deepEqual(sh.tracks, ["verify"]);
  assert.deepEqual((await pub(base, sh.token, "GET", "")).json.tracks, ["verify"]);
  // widening the procedures later does not silently widen the link
  assert.equal((await call(base, "PATCH", `/api/clients/${id}`, { procedures: [] }, c)).status, 400);
  const p = await call(base, "PATCH", `/api/clients/${id}`, { procedures: ["access", "verify"] }, c); assert.deepEqual(p.json.client.procedures, ["access", "verify"]);
  assert.deepEqual((await pub(base, sh.token, "GET", "")).json.tracks, ["verify"]);
  assert.ok((await call(base, "GET", `/api/clients/${id}`, null, c)).json.activity.some((a) => a.text.startsWith("Procedures set to")));
});

test("whatsapp procedure: status enums, client fields, uploads and tracks", async () => {
  const { server, base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const id = (await call(base, "POST", "/api/clients", { name: "Wa Co", procedures: ["whatsapp", "health"] }, c)).json.client.id;
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/whatsapp`, { status: "nope" }, c)).status, 400);
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/whatsapp`, { dnstatus: "maybe" }, c)).status, 400);
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/whatsapp`, { quality: "purple" }, c)).status, 400);
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/whatsapp`, { status: "review", dnstatus: "review", quality: "green", display: "Wa Co" }, c)).status, 200);
  const sh = (await call(base, "POST", `/api/clients/${id}/share`, { tracks: ["whatsapp", "access"] }, c)).json.share;
  assert.deepEqual(sh.tracks, ["whatsapp"]);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "whatsapp.display": "Wa Company", "whatsapp.number": "+961 1 000 000", "client.steps.whatsapp.3": true } })).status, 200);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "whatsapp.status": "live" } })).status, 400);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "whatsapp.dnstatus": "approved" } })).status, 400);
  const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(40, 3)]);
  assert.equal((await pub(base, sh.token, "POST", "/files?doc=whatsapp:wname&name=site.pdf", null, pdf)).status, 201);
  assert.equal((await pub(base, sh.token, "POST", "/files?doc=whatsapp:wpay&name=card.pdf", null, pdf)).status, 400);
  const view = (await pub(base, sh.token, "GET", "")).json;
  assert.equal(view.whatsapp.display, "Wa Company"); assert.equal(view.whatsapp.dnstatus, "review"); assert.equal(view.whatsapp.docs.wname, "have");
  assert.ok(!JSON.stringify(view).includes("green"));
  const row = (await call(base, "GET", "/api/clients", null, c)).json.clients.find((x) => x.id === id);
  assert.equal(row.whatsapp_status, "review"); assert.equal(row.wa_name_status, "review");
});

test("whatsapp name verification procedure is separate and limited", async () => {
  const { server, base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const id = (await call(base, "POST", "/api/clients", { name: "Name Co", procedures: ["wname"] }, c)).json.client.id;
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/wname`, { status: "maybe" }, c)).status, 400);
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/wname`, { status: "review" }, c)).status, 200);
  const sh = (await call(base, "POST", `/api/clients/${id}/share`, { tracks: ["wname", "whatsapp"] }, c)).json.share;
  assert.deepEqual(sh.tracks, ["wname"]);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "wname.display": "Name Company", "client.steps.wname.2": true } })).status, 200);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "wname.status": "approved" } })).status, 400);
  const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(40, 4)]);
  assert.equal((await pub(base, sh.token, "POST", "/files?doc=wname:nproof&name=proof.pdf", null, pdf)).status, 201);
  const v = (await pub(base, sh.token, "GET", "")).json; assert.equal(v.wname.display, "Name Company"); assert.equal(v.wname.status, "review"); assert.equal(v.wname.docs.nproof, "have");
  assert.equal((await call(base, "GET", "/api/clients", null, c)).json.clients.find((x) => x.id === id).wname_status, "review");
});

test("clients can be assigned to team members", async () => {
  const { server, base } = await boot();
  const admin = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const amal = (await call(base, "POST", "/api/users", { email: "amal@x.com", name: "Amal", role: "member", password: "longenough-1" }, admin)).json.user;
  const mem = (await call(base, "POST", "/api/login", { email: "amal@x.com", password: "longenough-1" })).cookie;
  // members can see who they can assign to
  const team = (await call(base, "GET", "/api/team", null, mem)).json.users; assert.deepEqual(team.map((u) => u.name).sort(), ["Amal", "Boss"]);
  assert.equal((await call(base, "GET", "/api/team", null)).status, 401);
  // the creator owns a new client by default; an owner can be chosen; nobody is allowed too
  const mine = (await call(base, "POST", "/api/clients", { name: "Default Co", procedures: ["verify"] }, mem)).json.client; assert.equal(mine.assigned_to, amal.id); assert.equal(mine.assigned_name, "Amal");
  const given = (await call(base, "POST", "/api/clients", { name: "Given Co", procedures: ["verify"], assigned_to: amal.id }, admin)).json.client; assert.equal(given.assigned_name, "Amal");
  const none = (await call(base, "POST", "/api/clients", { name: "Nobody Co", procedures: ["verify"], assigned_to: null }, admin)).json.client; assert.equal(none.assigned_to, null);
  assert.equal((await call(base, "POST", "/api/clients", { name: "Bad Co", procedures: ["verify"], assigned_to: 9999 }, admin)).status, 400);
  // reassigning is logged; unassigning too
  const re = await call(base, "PATCH", `/api/clients/${none.id}`, { assigned_to: amal.id }, mem); assert.equal(re.json.client.assigned_name, "Amal");
  await call(base, "PATCH", `/api/clients/${none.id}`, { assigned_to: null }, admin);
  const acts = (await call(base, "GET", `/api/clients/${none.id}`, null, admin)).json.activity.map((a) => a.text);
  assert.ok(acts.includes("Assigned to Amal")); assert.ok(acts.includes("Unassigned"));
  // a deactivated member can't be assigned new work, and existing assignments show they are inactive
  await call(base, "PATCH", `/api/users/${amal.id}`, { active: false }, admin);
  assert.equal((await call(base, "PATCH", `/api/clients/${none.id}`, { assigned_to: amal.id }, admin)).status, 400);
  const row = (await call(base, "GET", "/api/clients", null, admin)).json.clients.find((x) => x.id === given.id); assert.equal(row.assigned_active, false);
  assert.deepEqual((await call(base, "GET", "/api/team", null, admin)).json.users.map((u) => u.name), ["Boss"]);
});

test("bulk reassign: only the selected clients change, with checks and history", async () => {
  const { server, base } = await boot();
  const admin = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const amal = (await call(base, "POST", "/api/users", { email: "amal@x.com", name: "Amal", role: "member", password: "longenough-1" }, admin)).json.user;
  const mem = (await call(base, "POST", "/api/login", { email: "amal@x.com", password: "longenough-1" })).cookie;
  const mk = async (n) => (await call(base, "POST", "/api/clients", { name: n, procedures: ["verify"] }, admin)).json.client.id;
  const [a, b, c] = [await mk("A"), await mk("B"), await mk("C")];
  assert.equal((await call(base, "POST", "/api/clients/bulk-assign", { ids: [], assigned_to: amal.id }, mem)).status, 400);
  assert.equal((await call(base, "POST", "/api/clients/bulk-assign", { ids: [a] }, mem)).status, 400);            // must choose explicitly
  assert.equal((await call(base, "POST", "/api/clients/bulk-assign", { ids: [a], assigned_to: 9999 }, mem)).status, 400);
  assert.equal((await call(base, "POST", "/api/clients/bulk-assign", { ids: [a] }, null)).status, 401);
  const r = await call(base, "POST", "/api/clients/bulk-assign", { ids: [a, b, 12345, "x"], assigned_to: amal.id }, mem);
  assert.deepEqual(r.json, { changed: 2, unchanged: 0, missing: 1 });
  const rows = (await call(base, "GET", "/api/clients", null, admin)).json.clients; const by = (id) => rows.find((x) => x.id === id);
  assert.equal(by(a).assigned_name, "Amal"); assert.equal(by(b).assigned_name, "Amal"); assert.equal(by(c).assigned_name, "Boss");   // C untouched
  assert.deepEqual((await call(base, "POST", "/api/clients/bulk-assign", { ids: [a, b], assigned_to: amal.id }, mem)).json, { changed: 0, unchanged: 2, missing: 0 });
  assert.equal((await call(base, "POST", "/api/clients/bulk-assign", { ids: [a, b], assigned_to: null }, admin)).json.changed, 2);
  const acts = (await call(base, "GET", `/api/clients/${a}`, null, admin)).json.activity.map((x) => x.text);
  assert.ok(acts.includes("Assigned to Amal")); assert.ok(acts.includes("Unassigned"));
});

test("hader onboarding prerequisites: own procedure, limited client fields", async () => {
  const { server, base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const id = (await call(base, "POST", "/api/clients", { name: "Hader Co", procedures: ["hader"] }, c)).json.client.id;
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/hader`, { status: "maybe" }, c)).status, 400);
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/hader`, { connection: "teleported" }, c)).status, 400);
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/hader`, { status: "checking", portfolio: "Hader Co SAL", wa: "Hader Co SAL" }, c)).status, 200);
  const sh = (await call(base, "POST", `/api/clients/${id}/share`, { tracks: ["hader", "verify"] }, c)).json.share; assert.deepEqual(sh.tracks, ["hader"]);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "hader.wa": "Hader Co", "client.steps.hader.0": true } })).status, 200);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "hader.status": "ready" } })).status, 400);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "client.steps.hader.3": true } })).status, 200);
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "client.steps.hader.4": true } })).status, 400);
  assert.equal((await pub(base, sh.token, "POST", "/files?doc=hader:x&name=a.pdf", null, Buffer.from("%PDF-1.4 x"))).status, 400);
  const v = (await pub(base, sh.token, "GET", "")).json; assert.equal(v.hader.wa, "Hader Co"); assert.equal(v.hader.portfolio, "Hader Co SAL"); assert.equal(v.hader.status, "checking");
  assert.equal((await call(base, "GET", "/api/clients", null, c)).json.clients.find((x) => x.id === id).hader_status, "checking");
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/hader`, { status: "connected", tenant: "hader-co" }, c)).status, 200);
  assert.equal((await call(base, "GET", "/api/clients", null, c)).json.clients.find((x) => x.id === id).hader_status, "connected");
});

test("clients have a WhatsApp number that feeds the WhatsApp pages", async () => {
  const { server, base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const made = (await call(base, "POST", "/api/clients", { name: "Num Co", procedures: ["whatsapp", "wname"], whatsapp_number: "+961 70 199 559" }, c)).json.client;
  assert.equal(made.whatsapp_number, "+961 70 199 559");
  const upd = (await call(base, "PATCH", `/api/clients/${made.id}`, { whatsapp_number: "+961 81 277 765" }, c)).json.client; assert.equal(upd.whatsapp_number, "+961 81 277 765");
  assert.equal((await call(base, "PATCH", `/api/clients/${made.id}`, { name: "Num Co 2" }, c)).json.client.whatsapp_number, "+961 81 277 765"); // untouched by other edits
  const sh = (await call(base, "POST", `/api/clients/${made.id}/share`, {}, c)).json.share;
  const v = (await pub(base, sh.token, "GET", "")).json; assert.equal(v.whatsapp.number, "+961 81 277 765"); assert.equal(v.wname.number, "+961 81 277 765");
  await call(base, "PUT", `/api/clients/${made.id}/data/wname`, { number: "+961 3 000 000" }, c);
  assert.equal((await pub(base, sh.token, "GET", "")).json.wname.number, "+961 3 000 000"); // a number typed on the page wins
});

test("business profile: extra details and contacts are kept internal", async () => {
  const { server, base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const id = (await call(base, "POST", "/api/clients", { name: "Prof Co", procedures: ["verify"] }, c)).json.client.id;
  const prof = { legal: "Prof Company SAL", website: "https://prof.example", address: "Hamra, Beirut", contacts: [{ name: "Nicolas", role: "Director of Operations", phone: "+961 3 989 959", email: "n@prof.example" }] };
  assert.equal((await call(base, "PUT", `/api/clients/${id}/data/profile`, prof, c)).status, 200);
  const got = (await call(base, "GET", `/api/clients/${id}`, null, c)).json; assert.equal(got.data.profile.legal, "Prof Company SAL"); assert.equal(got.data.profile.contacts[0].name, "Nicolas");
  const sh = (await call(base, "POST", `/api/clients/${id}/share`, {}, c)).json.share;
  const view = JSON.stringify((await pub(base, sh.token, "GET", "")).json);
  assert.ok(!view.includes("Nicolas") && !view.includes("Prof Company SAL") && !view.includes("Hamra"));       // never shown on the client page
  assert.equal((await pub(base, sh.token, "POST", "/save", { set: { "profile.legal": "x" } })).status, 400);   // and not writable from it
});

test("holdings: businesses grouped under one contact, each still its own client", async () => {
  const { server, base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  assert.equal((await call(base, "POST", "/api/holdings", { name: " " }, c)).status, 400);
  const h = (await call(base, "POST", "/api/holdings", { name: "Burj on Bay", contact_name: "Edgard Broummana", contact_role: "Consultant", phone: "+961 3 786 708", email: "e@x.com" }, c)).json.holding;
  assert.equal((await call(base, "POST", "/api/holdings", { name: "burj ON bay" }, c)).status, 400);        // no duplicates, ignoring case
  const mk = async (n, extra = {}) => (await call(base, "POST", "/api/clients", { name: n, procedures: ["verify"], ...extra }, c)).json.client;
  const hotel = await mk("Hotel", { holding_id: h.id }), outlet = await mk("Outlet"), solo = await mk("Solo Co");
  assert.equal(hotel.holding_name, "Burj on Bay"); assert.equal(hotel.contact_name, ""); assert.equal(hotel.contact_name_eff, "Edgard Broummana");   // inherits the contact
  assert.equal((await call(base, "POST", "/api/clients", { name: "Bad", procedures: ["verify"], holding_id: 999 }, c)).status, 400);
  // own contact details override the holding's
  const own = (await call(base, "PATCH", `/api/clients/${hotel.id}`, { contact_name: "Someone Else" }, c)).json.client; assert.equal(own.contact_name_eff, "Someone Else");
  await call(base, "PATCH", `/api/clients/${hotel.id}`, { contact_name: "" }, c);
  // bulk grouping
  assert.equal((await call(base, "POST", "/api/clients/bulk-holding", { ids: [outlet.id] }, c)).status, 400);
  assert.deepEqual((await call(base, "POST", "/api/clients/bulk-holding", { ids: [hotel.id, outlet.id, 9999], holding_id: h.id }, c)).json, { changed: 1, unchanged: 1, missing: 1 });
  const one = (await call(base, "GET", `/api/holdings/${h.id}`, null, c)).json; assert.deepEqual(one.businesses.map((b) => b.name).sort(), ["Hotel", "Outlet"]); assert.equal(one.holding.businesses, 2);
  assert.equal((await call(base, "GET", "/api/holdings", null, c)).json.holdings[0].businesses, 2);
  const acts = (await call(base, "GET", `/api/clients/${outlet.id}`, null, c)).json.activity.map((a) => a.text); assert.ok(acts.includes("Added to holding Burj on Bay"));
  // updating the holding's contact flows to its businesses
  await call(base, "PATCH", `/api/holdings/${h.id}`, { contact_name: "Edgard B." }, c);
  assert.equal((await call(base, "GET", `/api/clients/${outlet.id}`, null, c)).json.client.contact_name_eff, "Edgard B.");
  // can't delete a holding that still has businesses; removing them first allows it
  assert.equal((await call(base, "DELETE", `/api/holdings/${h.id}`, null, c)).status, 400);
  await call(base, "POST", "/api/clients/bulk-holding", { ids: [hotel.id, outlet.id], holding_id: null }, c);
  assert.equal((await call(base, "GET", `/api/clients/${hotel.id}`, null, c)).json.client.holding_id, null);
  assert.equal((await call(base, "DELETE", `/api/holdings/${h.id}`, null, c)).status, 200);
  assert.equal((await call(base, "GET", "/api/holdings", null)).status, 401);
});

test("bulk delete removes clients with their files and history, admin only", async () => {
  const { base } = await boot();
  const c = (await call(base, "POST", "/api/login", { email: "boss@x.com", password: "correct-horse-1" })).cookie;
  const a = (await call(base, "POST", "/api/clients", { name: "Keep", procedures: ["access"] }, c)).json.client;
  const b = (await call(base, "POST", "/api/clients", { name: "Drop", procedures: ["access"] }, c)).json.client;
  assert.equal((await call(base, "POST", "/api/clients/bulk-delete", { ids: [] }, c)).status, 400);
  const r = await call(base, "POST", "/api/clients/bulk-delete", { ids: [b.id, 9999] }, c);
  assert.deepEqual(r.json, { deleted: 1, names: ["Drop"] });
  assert.equal((await call(base, "GET", "/api/clients/" + b.id, null, c)).status, 404);
  assert.equal((await call(base, "GET", "/api/clients/" + a.id, null, c)).status, 200);
  await call(base, "POST", "/api/users", { email: "m@x.com", name: "M", role: "member", password: "member-pass-123" }, c);
  const m = (await call(base, "POST", "/api/login", { email: "m@x.com", password: "member-pass-123" })).cookie;
  assert.equal((await call(base, "POST", "/api/clients/bulk-delete", { ids: [a.id] }, m)).status, 403);
});
