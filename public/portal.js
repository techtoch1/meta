(function () {
  "use strict";
  var root = document.getElementById("root"), modal = document.getElementById("modal"), toastEl = document.getElementById("toast");
  var me = null, cur = null, saveT = {}, dirty = {};

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ic(n, c) { return '<svg class="' + (c || "ic") + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }
  function toast(t) { toastEl.textContent = t; toastEl.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.hidden = true; }, 2600); }
  function api(method, path, body) {
    return fetch(path, { method: method, headers: { "Content-Type": "application/json", "X-Requested-With": "aligned" }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && path !== "/api/login") { me = null; showLogin(); throw new Error("Please sign in."); }
        if (!r.ok) throw new Error(j.error || "Something went wrong."); return j; }); });
  }
  function getPath(o, k) { return k.split(".").reduce(function (a, p) { return a == null ? undefined : a[p]; }, o); }
  function setPath(o, k, v) { var ps = k.split("."), x = o; for (var i = 0; i < ps.length - 1; i++) { if (x[ps[i]] == null || typeof x[ps[i]] !== "object") x[ps[i]] = {}; x = x[ps[i]]; } x[ps[ps.length - 1]] = v; }
  function today() { return new Date().toISOString().slice(0, 10); }
  function ago(iso) {
    if (!iso) return "never"; var s = (Date.now() - Date.parse(iso)) / 1000;
    if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago";
    if (s < 86400 * 30) return Math.floor(s / 86400) + " d ago"; return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  function fmtDate(d) { return d ? new Date(d + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : ""; }

  var ACCESS = [["none", "No issue / not checked", "none"], ["investigating", "Finding the admin", "warn"], ["requested", "Access requested", "warn"], ["claim", "Claim with Meta", "bad"], ["recovered", "Access recovered", "ok"]];
  var VERIFY = [["not_started", "Not started", "none"], ["gathering", "Gathering documents", "warn"], ["domain", "Domain verified", "info"], ["submitted", "Submitted to Meta", "info"], ["approved", "Verified", "ok"], ["rejected", "Rejected", "bad"]];
  function chip(list, v) { var x = list.filter(function (a) { return a[0] === v; })[0] || list[0]; return '<span class="chip ' + x[2] + '">' + esc(x[1]) + "</span>"; }
  function opts(list, v) { return list.map(function (a) { return '<option value="' + a[0] + '"' + (a[0] === v ? " selected" : "") + ">" + esc(a[1]) + "</option>"; }).join(""); }

  var ASSETS = ["Business Portfolio", "Facebook Page", "Instagram account", "Ad account(s)", "WhatsApp account", "WhatsApp number(s)", "Pixel / dataset", "Verified domain", "Product catalog", "Other"];
  var STEPS_ACCESS = [
    ["Asset IDs recorded", "Page ID, Business Portfolio ID, ad account and WhatsApp IDs, URLs."],
    ["Find the current admin", "Page transparency section; former staff, past agencies, the web developer. Search company mailboxes for old facebookmail.com role invitations."],
    ["Ask the admin to re-add the client, or send a request", "From the client’s portfolio: Business Settings → Accounts → Pages → request access."],
    ["Prepare the claimant’s profile", "Owner or authorised representative: real name, 2FA on, not restricted. The claim must come from them, not from Aligned."],
    ["Collect documents", "Names and addresses must match exactly across all documents."],
    ["Submit the claim through Meta support", "Include IDs and a short explanation."],
    ["Follow up until resolved", "Tickets are often closed automatically. Reopen and log every ticket."],
    ["Lock down once access is back", "Backup admin, 2FA, move assets into the client’s own portfolio."]
  ];
  var DOCS = [["id", "Government ID of the claimant", "Name must match the Facebook profile submitting the claim."], ["reg", "Commercial registration", "Showing the legal business name."], ["bill", "Utility bill or official document", "Business name and address, recent."], ["mail", "Company-domain email for the claimant", "Ideally on a domain verified in the portfolio."], ["auth", "Proof the claimant is authorised", "Owner, or a signed authorisation letter on letterhead."], ["note", "Statement about the former admin", "Who they were and when they left."]];
  var STEPS_VERIFY = [["Papers gathered", "Registration, utility bill or bank statement, business phone, website, work email."], ["Details match everywhere", "Legal name and address identical on papers, Business info and website."], ["Domain added to the portfolio", "Brand safety → Domains, DNS TXT record on the client’s domain."], ["Verification started in Meta", "Security Center → Start verification. Upload the papers."], ["Meta’s decision received", "If rejected, fix the mismatch Meta mentions and resubmit."]];
  var HEALTH = [
    ["Do at least two people at the client have full control?", "Owner plus a trusted backup."], ["Are the Page, Instagram and ad account owned by the client’s own portfolio?", "Not an agency or ex-employee’s portfolio."],
    ["Are former employees and old agencies removed?", "Remove anyone who has left or is unknown."], ["Is two-factor on for every admin?", "Authenticator app preferred."],
    ["Is the business verified by Meta?", "Security Center shows verified."], ["Is the portfolio contact email on the company domain?", "Not a personal Gmail."]
  ];

  /* ---------- login ---------- */
  function showLogin(msg) {
    root.innerHTML = '<div class="login"><div class="brand"><img src="/assets/logo-blue.svg" alt="ALIGNED"><img class="ghost" src="/assets/logo-blue.svg" alt=""><div><h2>Every client’s Meta access, in one place.</h2><p>Track who controls each Page, what’s missing for verification, and what to do next.</p></div></div>' +
      '<div class="formside"><form id="lf" novalidate><h1>Sign in</h1><p class="sub">Aligned team members only.</p><div id="lerr"></div>' +
      '<div class="field"><label for="le">Email</label><input id="le" type="email" autocomplete="username" required></div>' +
      '<div class="field"><label for="lp">Password</label><input id="lp" type="password" autocomplete="current-password" required></div>' +
      '<button class="btn" type="submit" id="lb">Sign in</button></form></div></div>';
    if (msg) $("#lerr").innerHTML = '<div class="err">' + esc(msg) + "</div>";
    function $(s) { return root.querySelector(s); }
    $("#le").focus();
    $("#lf").addEventListener("submit", function (e) {
      e.preventDefault(); var b = $("#lb"); b.disabled = true;
      api("POST", "/api/login", { email: $("#le").value, password: $("#lp").value }).then(function (r) { me = r.user; location.hash = "#/clients"; route(); })
        .catch(function (x) { $("#lerr").innerHTML = '<div class="err">' + esc(x.message) + "</div>"; b.disabled = false; $("#lp").value = ""; $("#lp").focus(); });
    });
  }

  /* ---------- shell ---------- */
  function shell(active, inner) {
    return '<div class="shell"><aside class="side"><div class="logo"><img src="/assets/logo-dark.svg" alt="ALIGNED"></div><nav aria-label="Main">' +
      '<a href="#/clients"' + (active === "clients" ? ' aria-current="page"' : "") + ">" + ic("building") + '<span class="t">Clients</span></a>' +
      (me.role === "admin" ? '<a href="#/team"' + (active === "team" ? ' aria-current="page"' : "") + ">" + ic("users") + '<span class="t">Team</span></a>' : "") +
      '<a href="/guide" target="_blank" rel="noopener">' + ic("guide") + '<span class="t">Client guide</span></a>' +
      '<a href="#/account"' + (active === "account" ? ' aria-current="page"' : "") + ">" + ic("user") + '<span class="t">My account</span></a></nav>' +
      '<div class="who"><b>' + esc(me.name) + '</b><span class="e">' + esc(me.email) + '</span><br><button type="button" data-act="logout">' + ic("out", "ic s") + "Sign out</button></div></aside>" +
      '<main class="main" id="main" tabindex="-1">' + inner + "</main></div>";
  }

  /* ---------- clients list ---------- */
  var listState = { q: "", archived: false, rows: [] };
  function viewClients() {
    root.innerHTML = shell("clients", '<div class="head"><div><p class="eyebrow">Clients</p><h1>Client access</h1></div><div class="actions"><button class="btn" data-act="newclient">' + ic("plus") + 'New client</button></div></div><div id="cl"><p class="muted">Loading…</p></div>');
    loadList();
  }
  function loadList() {
    api("GET", "/api/clients?archived=" + (listState.archived ? 1 : 0)).then(function (r) { listState.rows = r.clients; paintList(); }).catch(function (e) { var c = document.getElementById("cl"); if (c) c.innerHTML = '<div class="err">' + esc(e.message) + "</div>"; });
  }
  function paintList() {
    var el = document.getElementById("cl"); if (!el) return;
    var rows = listState.rows, t = today(), q = listState.q.toLowerCase();
    var shown = rows.filter(function (c) { return !q || (c.name + " " + c.contact_name + " " + c.email + " " + c.phone).toLowerCase().indexOf(q) >= 0; });
    var needs = rows.filter(function (c) { return ["investigating", "requested", "claim"].indexOf(c.access_status) >= 0; }).length;
    var prog = rows.filter(function (c) { return ["gathering", "domain", "submitted"].indexOf(c.verify_status) >= 0; }).length;
    var ver = rows.filter(function (c) { return c.verify_status === "approved"; }).length;
    var over = rows.filter(function (c) { return c.review_date && c.review_date < t; }).length;
    var html = "";
    if (!listState.archived) html += '<div class="stats"><div class="stat info"><b>' + rows.length + "</b><span>Active clients</span></div><div class=\"stat " + (needs ? "bad" : "") + '"><b>' + needs + "</b><span>Need access help</span></div><div class=\"stat " + (prog ? "warn" : "") + '"><b>' + prog + "</b><span>Verification in progress</span></div><div class=\"stat ok\"><b>" + ver + "</b><span>Verified</span></div><div class=\"stat " + (over ? "warn" : "") + '"><b>' + over + "</b><span>Reviews overdue</span></div></div>";
    html += '<div class="toolbar"><div class="search">' + ic("search") + '<input type="search" id="sq" placeholder="Search clients" aria-label="Search clients" value="' + esc(listState.q) + '"></div><button class="btn plain sm" data-act="togglearch">' + (listState.archived ? "Show active clients" : "Show archived") + "</button></div>";
    if (!rows.length) html += '<div class="panel empty"><h2>' + (listState.archived ? "No archived clients" : "No clients yet") + "</h2><p>" + (listState.archived ? "Archived clients appear here." : "Add your first client to start tracking their access and verification.") + "</p>" + (listState.archived ? "" : '<button class="btn" data-act="newclient">' + ic("plus") + "New client</button>") + "</div>";
    else if (!shown.length) html += '<div class="panel empty"><h2>No match</h2><p>Nothing matches “' + esc(listState.q) + "”.</p></div>";
    else html += '<div class="tablewrap"><table><thead><tr><th>Client</th><th>Access</th><th>Verification</th><th>Health check</th><th>Next review</th><th>Updated</th></tr></thead><tbody>' + shown.map(function (c) {
      var h = c.health_answered ? (c.health_issues ? '<span class="chip bad">' + c.health_issues + " issue" + (c.health_issues > 1 ? "s" : "") + "</span>" : '<span class="chip ok">All good</span>') : '<span class="chip none">Not checked</span>';
      var r = c.review_date ? '<span class="' + (c.review_date < t ? "chip bad" : "") + '">' + esc(fmtDate(c.review_date)) + "</span>" : '<span class="muted">Not set</span>';
      return '<tr class="click" data-go="#/clients/' + c.id + '/overview" tabindex="0"><td><div class="nm">' + esc(c.name) + '</div><div class="sub">' + esc(c.contact_name || c.email || "") + "</div></td><td>" + chip(ACCESS, c.access_status) + "</td><td>" + chip(VERIFY, c.verify_status) + "</td><td>" + h + "</td><td>" + r + '</td><td class="muted">' + ago(c.updated_at) + "</td></tr>";
    }).join("") + "</tbody></table></div>";
    var focus = document.activeElement && document.activeElement.id === "sq", pos = focus ? document.activeElement.selectionStart : 0;
    el.innerHTML = html; if (focus) { var s = document.getElementById("sq"); s.focus(); s.setSelectionRange(pos, pos); }
  }

  /* ---------- client page ---------- */
  var TABS = [["overview", "Overview"], ["assets", "Assets"], ["access", "Access recovery"], ["verify", "Verification"], ["health", "Health check"], ["activity", "Activity"]];
  function viewClient(id, tab) {
    tab = TABS.some(function (t) { return t[0] === tab; }) ? tab : "overview";
    if (cur && String(cur.client.id) === String(id)) return paintClient(tab);
    root.innerHTML = shell("clients", '<p class="muted">Loading…</p>');
    api("GET", "/api/clients/" + id).then(function (r) { cur = r; paintClient(tab); }).catch(function (e) { root.innerHTML = shell("clients", '<a class="back" href="#/clients">' + ic("left") + 'All clients</a><div class="err">' + esc(e.message) + "</div>"); });
  }
  function headChips() { return chip(ACCESS, (cur.data.access || {}).status || "none") + " " + chip(VERIFY, (cur.data.verify || {}).status || "not_started"); }
  function paintClient(tab) {
    var c = cur.client;
    var inner = '<a class="back" href="#/clients">' + ic("left") + 'All clients</a><div class="head"><div><p class="eyebrow">' + esc([c.country, c.contact_name].filter(Boolean).join(" · ") || "Client") + "</p><h1>" + esc(c.name) + (c.archived ? ' <span class="chip none">Archived</span>' : "") + '</h1></div><div class="actions" id="chips">' + headChips() + "</div></div>" +
      '<div class="tabs" role="tablist">' + TABS.map(function (t) { return '<a href="#/clients/' + c.id + "/" + t[0] + '"' + (t[0] === tab ? ' aria-current="page"' : "") + ">" + t[1] + "</a>"; }).join("") + "</div>" + '<div id="tab">' + T[tab]() + "</div>";
    root.innerHTML = shell("clients", inner); window.scrollTo(0, 0);
  }
  function savedBar() { return '<div class="head head-s"><span class="muted small">Changes save automatically.</span><span class="saved" id="saved" role="status"></span></div>'; }
  function tx(s, k, label, extra) { var v = getPath(cur.data[s] || {}, k); return '<div class="field"><label for="f_' + s + k + '">' + label + '</label><input type="text" id="f_' + s + k + '" data-s="' + s + '" data-k="' + k + '" value="' + esc(v || "") + '"' + (extra || "") + "></div>"; }
  function ta(s, k, label) { var v = getPath(cur.data[s] || {}, k); return '<div class="field"><label for="f_' + s + k + '">' + label + '</label><textarea id="f_' + s + k + '" data-s="' + s + '" data-k="' + k + '">' + esc(v || "") + "</textarea></div>"; }
  function sel(s, k, label, list) { var v = getPath(cur.data[s] || {}, k) || list[0][0]; return '<div class="field"><label for="f_' + s + k + '">' + label + '</label><select id="f_' + s + k + '" data-s="' + s + '" data-k="' + k + '">' + opts(list, v) + "</select></div>"; }
  function cb(s, k, title, desc) { var on = !!getPath(cur.data[s] || {}, k), id = "c_" + s + k.replace(/\W/g, ""); return '<div class="rowline' + (on ? " done" : "") + '"><input type="checkbox" id="' + id + '" data-s="' + s + '" data-k="' + k + '" data-bool="1"' + (on ? " checked" : "") + '><div><label class="t" for="' + id + '">' + esc(title) + '</label><div class="d">' + esc(desc || "") + "</div></div></div>"; }
  function seg3(s, k, vals, labels, classes) { var v = getPath(cur.data[s] || {}, k) || ""; return '<div class="seg" role="radiogroup">' + vals.map(function (x, i) { var id = "g_" + s + k.replace(/\W/g, "") + x; return '<input type="radio" id="' + id + '" name="' + id.slice(0, -x.length) + '" data-s="' + s + '" data-k="' + k + '" value="' + x + '"' + (v === x ? " checked" : "") + '><label class="' + classes[i] + '" for="' + id + '">' + labels[i] + "</label>"; }).join("") + "</div>"; }

  var T = {
    overview: function () {
      var c = cur.client, d = cur.data, h = d.health && d.health.answers ? Object.keys(d.health.answers).filter(function (k) { return d.health.answers[k]; }).length : 0;
      var f = function (k, l, t) { return '<div class="field"><label for="o_' + k + '">' + l + '</label><input id="o_' + k + '" type="' + (t || "text") + '" data-o="' + k + '" value="' + esc(c[k] || "") + '"></div>'; };
      return '<div class="summary"><div class="panel"><span class="lbl">Access recovery</span>' + chip(ACCESS, (d.access || {}).status || "none") + '</div><div class="panel"><span class="lbl">Verification</span>' + chip(VERIFY, (d.verify || {}).status || "not_started") + '</div><div class="panel"><span class="lbl">Health check</span>' +
        (h ? (c.health_issues ? '<span class="chip bad">' + c.health_issues + " to fix</span>" : '<span class="chip ok">All good</span>') : '<span class="chip none">Not checked</span>') + "</div></div>" +
        '<div class="panel"><h2>Client details</h2><div class="grid2">' + f("name", "Business name") + f("country", "Country") + f("contact_name", "Contact person") + f("contact_role", "Their role") + f("phone", "Phone") + f("email", "Email", "email") + f("review_date", "Next review date", "date") + "</div>" +
        '<div class="field"><label for="o_notes">Notes</label><textarea id="o_notes" data-o="notes">' + esc(c.notes || "") + '</textarea></div><div class="toolbar"><button class="btn" data-act="savedetails">Save details</button>' +
        '<button class="btn danger" data-act="archive">' + (c.archived ? "Restore client" : "Archive client") + '</button></div></div>' +
        '<div class="panel"><h2>Send the client the guide</h2><p class="muted">A plain-language walkthrough clients can follow themselves, with direct links into Meta.</p><div class="copyrow"><code>' + esc(location.origin + "/guide") + '</code><button class="btn ghost sm" data-act="copyguide">Copy link</button><a class="btn plain sm" href="/guide" target="_blank" rel="noopener">Open ' + ic("ext", "ic s") + "</a></div></div>";
    },
    assets: function () {
      var rows = (cur.data.assets && cur.data.assets.rows) || {};
      return savedBar() + '<div class="panel"><h2>Asset inventory</h2><p class="muted">One row per asset. “Owner” is the Business Portfolio that owns it, which can differ from who has access. Meta support can’t act on a claim without IDs.</p><div class="tablewrap"><table><thead><tr><th>Asset</th><th>Name / handle</th><th>ID</th><th>Owned by (portfolio)</th><th>Client has full control?</th></tr></thead><tbody>' +
        ASSETS.map(function (a, i) {
          var r = rows[i] || {}, p = "rows." + i + ".";
          return '<tr class="mini"><td><b>' + a + '</b></td><td><input type="text" aria-label="' + a + ' name" data-s="assets" data-k="' + p + 'name" value="' + esc(r.name || "") + '"></td><td><input type="text" aria-label="' + a + ' ID" data-s="assets" data-k="' + p + 'id" value="' + esc(r.id || "") + '"></td><td><input type="text" aria-label="' + a + ' owner" data-s="assets" data-k="' + p + 'owner" value="' + esc(r.owner || "") + '"></td><td><select aria-label="' + a + ' control" data-s="assets" data-k="' + p + 'ctl">' + opts([["", "—"], ["yes", "Yes"], ["no", "No"], ["na", "N/A"]], r.ctl || "") + "</select></td></tr>";
        }).join("") + "</tbody></table></div></div>";
    },
    access: function () {
      var a = cur.data.access || {}, t = a.tickets || [];
      return savedBar() + '<div class="panel"><h2>Where things stand</h2><div class="grid2">' + sel("access", "status", "Status", ACCESS) + sel("access", "who", "Who set the Page up?", [["", "Not known"], ["former", "A former employee"], ["agency", "An agency or freelancer"], ["developer", "The website developer"], ["family", "A family member or friend"]]) +
        tx("access", "contact", "Their contact (if known)") + tx("access", "page", "Page link or ID") + "</div>" + ta("access", "notes", "Notes") + "</div>" +
        '<div class="panel"><h2>Steps</h2><p class="muted">Work through them in order. Most cases are solved at steps 2 or 3 without contacting Meta.</p>' + STEPS_ACCESS.map(function (s, i) { return cb("access", "steps." + i, (i + 1) + ". " + s[0], s[1]); }).join("") + "</div>" +
        '<div class="panel"><h2>Documents for the claim</h2>' + DOCS.map(function (d) { return '<div class="docrow"><div><div class="t">' + esc(d[1]) + '</div><div class="d">' + esc(d[2]) + "</div></div>" + seg3("access", "docs." + d[0], ["have", "missing"], ["Have", "Missing"], ["y", "n"]) + "</div>"; }).join("") + "</div>" +
        '<div class="panel"><h2>Meta support ticket log</h2><div class="tablewrap"><table class="mini"><thead><tr><th>Date</th><th>Channel</th><th>Ticket / case #</th><th>Outcome / next step</th><th></th></tr></thead><tbody>' +
        t.map(function (r, i) { var p = "tickets." + i + "."; return "<tr><td><input type=\"date\" aria-label=\"Date\" data-s=\"access\" data-k=\"" + p + 'date" value="' + esc(r.date || "") + '"></td><td><input type="text" aria-label="Channel" data-s="access" data-k="' + p + 'channel" value="' + esc(r.channel || "") + '"></td><td><input type="text" aria-label="Case number" data-s="access" data-k="' + p + 'case" value="' + esc(r.case || "") + '"></td><td><input type="text" aria-label="Outcome" data-s="access" data-k="' + p + 'outcome" value="' + esc(r.outcome || "") + '"></td><td><button class="btn plain sm" data-act="delticket" data-i="' + i + '" aria-label="Remove row">' + ic("x", "ic s") + "</button></td></tr>"; }).join("") +
        '</tbody></table></div><p><button class="btn ghost sm" data-act="addticket">' + ic("plus", "ic s") + "Add ticket</button></p></div>";
    },
    verify: function () {
      return savedBar() + '<div class="panel"><h2>Verification status</h2><div class="grid2">' + sel("verify", "status", "Status", VERIFY) + tx("verify", "ref", "Meta case or reference") + '<div class="field"><label for="f_vsub">Submitted on</label><input type="date" id="f_vsub" data-s="verify" data-k="submitted" value="' + esc((cur.data.verify || {}).submitted || "") + '"></div>' + tx("verify", "txt", "Domain DNS TXT record") + "</div>" + ta("verify", "notes", "Notes, including any rejection reason") + "</div>" +
        '<div class="panel"><h2>Business details (must match exactly everywhere)</h2><div class="grid2">' + tx("verify", "details.name", "Legal business name") + tx("verify", "details.addr", "Address") + tx("verify", "details.phone", "Phone") + tx("verify", "details.site", "Website") + tx("verify", "details.mail", "Work email") + "</div></div>" +
        '<div class="panel"><h2>Steps</h2>' + STEPS_VERIFY.map(function (s, i) { return cb("verify", "steps." + i, (i + 1) + ". " + s[0], s[1]); }).join("") + "</div>";
    },
    health: function () {
      var a = (cur.data.health || {}).answers || {};
      return savedBar() + '<div class="panel"><h2>Health check</h2><p class="muted">Run this with the client on screen. Anything marked No becomes a to-do and shows on the client list.</p>' + HEALTH.map(function (q, i) {
        return '<div class="q"><div><b>' + esc(q[0]) + '</b><div class="why">' + esc(q[1]) + "</div></div>" + seg3("health", "answers." + i, ["y", "n", "u"], ["Yes", "No", "Not sure"], ["y", "n", "u"]) + '<textarea aria-label="Notes for question ' + (i + 1) + '" placeholder="Notes" data-s="health" data-k="notes.' + i + '">' + esc(getPath(cur.data.health || {}, "notes." + i) || "") + "</textarea></div>";
      }).join("") + "</div>" + (Object.keys(a).length ? '<p class="muted small">Next review date is set on the Overview tab.</p>' : "");
    },
    activity: function () {
      var feed = cur.activity.length ? cur.activity.map(function (a) {
        return '<div class="ev ' + a.kind + '"><div class="dot">' + ic(a.kind === "note" ? "note" : a.kind === "status" ? "flag" : "check", "ic s") + '</div><div><div class="txt">' + esc(a.text) + '</div><div class="meta">' + esc(a.user || "System") + " · " + ago(a.at) + "</div></div></div>";
      }).join("") : '<p class="muted">Nothing yet.</p>';
      return '<div class="panel"><h2>Add a note</h2><div class="field"><label for="nt" class="lbl">What happened? (calls, messages sent, decisions)</label><textarea id="nt"></textarea></div><button class="btn" data-act="addnote">Add note</button></div><div class="panel"><h2>History</h2><div class="feed">' + feed + "</div></div>";
    }
  };

  /* ---------- autosave ---------- */
  function setSaved(txt, bad) { var s = document.getElementById("saved"); if (s) { s.textContent = txt; s.className = "saved" + (bad ? " err" : ""); } }
  function flush(sec) {
    clearTimeout(saveT[sec]); if (!dirty[sec] || !cur) return Promise.resolve(); delete dirty[sec];
    setSaved("Saving…");
    return api("PUT", "/api/clients/" + cur.client.id + "/data/" + sec, cur.data[sec] || {}).then(function () {
      setSaved("All changes saved"); var c = document.getElementById("chips"); if (c) c.innerHTML = headChips();
    }).catch(function (e) { dirty[sec] = true; setSaved("Couldn’t save: " + e.message, true); });
  }
  function touch(sec) { dirty[sec] = true; setSaved("Saving…"); clearTimeout(saveT[sec]); saveT[sec] = setTimeout(function () { flush(sec); }, 700); }
  function flushAll() { return Promise.all(Object.keys(dirty).map(flush)); }
  document.addEventListener("visibilitychange", function () { if (document.hidden) flushAll(); });
  window.addEventListener("beforeunload", function (e) { if (Object.keys(dirty).length) { flushAll(); e.preventDefault(); } });

  /* ---------- team + account ---------- */
  function viewTeam() {
    if (me.role !== "admin") { location.hash = "#/clients"; return; }
    root.innerHTML = shell("team", '<div class="head"><div><p class="eyebrow">Team</p><h1>Who can sign in</h1></div><div class="actions"><button class="btn" data-act="newuser">' + ic("plus") + 'Add team member</button></div></div><div id="tm"><p class="muted">Loading…</p></div>');
    api("GET", "/api/users").then(function (r) {
      window.__users = r.users;
      $id("tm").innerHTML = '<div class="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead><tbody>' + r.users.map(function (u) {
        return "<tr><td class=\"nm\">" + esc(u.name) + (u.id === me.id ? ' <span class="muted small">(you)</span>' : "") + "</td><td>" + esc(u.email) + "</td><td>" + (u.role === "admin" ? "Admin" : "Team member") + "</td><td>" + (u.active ? '<span class="chip ok">Active</span>' : '<span class="chip none">Deactivated</span>') + '</td><td class="muted">' + ago(u.last_login) + '</td><td><button class="btn plain sm" data-act="edituser" data-id="' + u.id + '">Edit</button></td></tr>';
      }).join("") + '</tbody></table></div><p class="muted small">Admins can add people and reset passwords. Team members can see and edit every client.</p>';
    });
  }
  function $id(i) { return document.getElementById(i); }
  function viewAccount() {
    root.innerHTML = shell("account", '<div class="head"><div><p class="eyebrow">My account</p><h1>' + esc(me.name) + '</h1></div></div><div class="panel narrow"><h2>Change password</h2><div id="pe"></div><div class="field"><label for="pc">Current password</label><input type="password" id="pc" autocomplete="current-password"></div><div class="field"><label for="pn">New password (at least 10 characters)</label><input type="password" id="pn" autocomplete="new-password"></div><button class="btn" data-act="changepw">Change password</button></div>');
  }

  /* ---------- modals ---------- */
  function openModal(html) { modal.innerHTML = '<div class="dialog" role="dialog" aria-modal="true">' + html + "</div>"; modal.hidden = false; var f = modal.querySelector("input,select,textarea"); if (f) f.focus(); }
  function closeModal() { modal.hidden = true; modal.innerHTML = ""; }
  modal.addEventListener("click", function (e) { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !modal.hidden) closeModal(); });
  function mf(id, label, type, val, extra) { return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" type="' + (type || "text") + '" value="' + esc(val || "") + '" ' + (extra || "") + "></div>"; }
  function randomPw() { var a = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789", b = new Uint32Array(14); crypto.getRandomValues(b); return Array.prototype.map.call(b, function (n) { return a[n % a.length]; }).join(""); }

  /* ---------- events ---------- */
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t.id === "sq") { listState.q = t.value; paintList(); return; }
    if (t.dataset && t.dataset.s && t.type !== "checkbox" && t.type !== "radio") { var d = cur.data; d[t.dataset.s] = d[t.dataset.s] || {}; setPath(d[t.dataset.s], t.dataset.k, t.value); touch(t.dataset.s); }
  });
  document.addEventListener("change", function (e) {
    var t = e.target; if (!t.dataset || !t.dataset.s) return;
    var d = cur.data; d[t.dataset.s] = d[t.dataset.s] || {};
    if (t.type === "checkbox") { setPath(d[t.dataset.s], t.dataset.k, t.checked); var r = t.closest(".rowline"); if (r) r.classList.toggle("done", t.checked); }
    else if (t.type === "radio" && !t.checked) return; else setPath(d[t.dataset.s], t.dataset.k, t.value);
    touch(t.dataset.s);
  });
  document.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("tr.click")) { e.preventDefault(); location.hash = e.target.dataset.go; } });
  document.addEventListener("click", function (e) {
    var row = e.target.closest("tr.click"); if (row && !e.target.closest("a,button")) { location.hash = row.dataset.go; return; }
    var b = e.target.closest("[data-act]"); if (!b) return; var act = b.dataset.act;
    var fail = function (x) { toast(x.message); };
    if (act === "logout") { flushAll().then(function () { return api("POST", "/api/logout"); }).catch(function () {}).then(function () { me = null; cur = null; showLogin(); }); }
    else if (act === "togglearch") { listState.archived = !listState.archived; loadList(); }
    else if (act === "newclient") {
      var rd = new Date(); rd.setMonth(rd.getMonth() + 6);
      openModal("<h2>New client</h2><div id=\"me\"></div>" + mf("nc_name", "Business name", "text", "", "required") + '<div class="grid2">' + mf("nc_contact", "Contact person") + mf("nc_role", "Their role") + mf("nc_phone", "Phone") + mf("nc_email", "Email", "email") + mf("nc_country", "Country") + mf("nc_review", "Next review date", "date", rd.toISOString().slice(0, 10)) + '</div><div class="foot"><button class="btn plain" data-act="closemodal">Cancel</button><button class="btn" data-act="createclient">Create client</button></div>');
    }
    else if (act === "createclient") {
      api("POST", "/api/clients", { name: $id("nc_name").value, contact_name: $id("nc_contact").value, contact_role: $id("nc_role").value, phone: $id("nc_phone").value, email: $id("nc_email").value, country: $id("nc_country").value, review_date: $id("nc_review").value })
        .then(function (r) { closeModal(); cur = null; location.hash = "#/clients/" + r.client.id + "/overview"; }).catch(function (x) { $id("me").innerHTML = '<div class="err">' + esc(x.message) + "</div>"; });
    }
    else if (act === "closemodal") closeModal();
    else if (act === "savedetails") {
      var body = {}; document.querySelectorAll("[data-o]").forEach(function (i) { body[i.dataset.o] = i.value; });
      api("PATCH", "/api/clients/" + cur.client.id, body).then(function (r) { cur.client = r.client; toast("Details saved"); }).catch(fail);
    }
    else if (act === "archive") {
      api("PATCH", "/api/clients/" + cur.client.id, { archived: !cur.client.archived }).then(function () { cur = null; toast("Done"); location.hash = "#/clients"; }).catch(fail);
    }
    else if (act === "copyguide") {
      var url = location.origin + "/guide"; var ok = function () { toast("Link copied"); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, function () { toast(url); }); else toast(url);
    }
    else if (act === "addticket") { var a = cur.data.access = cur.data.access || {}; a.tickets = a.tickets || []; a.tickets.push({ date: today() }); touch("access"); flush("access").then(function () { paintClient("access"); }); }
    else if (act === "delticket") { cur.data.access.tickets.splice(Number(b.dataset.i), 1); touch("access"); flush("access").then(function () { paintClient("access"); }); }
    else if (act === "addnote") {
      var tx2 = $id("nt").value; api("POST", "/api/clients/" + cur.client.id + "/notes", { text: tx2 }).then(function () { return api("GET", "/api/clients/" + cur.client.id); }).then(function (r) { cur = r; paintClient("activity"); toast("Note added"); }).catch(fail);
    }
    else if (act === "newuser") {
      openModal('<h2>Add team member</h2><div id="me"></div>' + mf("nu_name", "Name") + mf("nu_email", "Work email", "email") + '<div class="field"><label for="nu_role">Role</label><select id="nu_role"><option value="member">Team member</option><option value="admin">Admin</option></select></div>' + mf("nu_pw", "Temporary password", "text", randomPw(), 'autocomplete="off"') + '<p class="muted small">Share this with them privately. They can change it under My account.</p><div class="foot"><button class="btn plain" data-act="closemodal">Cancel</button><button class="btn" data-act="createuser">Add member</button></div>');
    }
    else if (act === "createuser") {
      api("POST", "/api/users", { name: $id("nu_name").value, email: $id("nu_email").value, role: $id("nu_role").value, password: $id("nu_pw").value })
        .then(function () { closeModal(); toast("Team member added"); viewTeam(); }).catch(function (x) { $id("me").innerHTML = '<div class="err">' + esc(x.message) + "</div>"; });
    }
    else if (act === "edituser") {
      var u = window.__users.filter(function (x) { return String(x.id) === b.dataset.id; })[0];
      openModal("<h2>Edit " + esc(u.name) + '</h2><div id="me"></div>' + mf("eu_name", "Name", "text", u.name) + '<div class="field"><label for="eu_role">Role</label><select id="eu_role"><option value="member"' + (u.role === "member" ? " selected" : "") + '>Team member</option><option value="admin"' + (u.role === "admin" ? " selected" : "") + '>Admin</option></select></div><div class="field"><label for="eu_active">Status</label><select id="eu_active"><option value="1"' + (u.active ? " selected" : "") + '>Active</option><option value="0"' + (!u.active ? " selected" : "") + '>Deactivated (cannot sign in)</option></select></div>' + mf("eu_pw", "Set a new password (leave empty to keep)", "text", "", 'autocomplete="off"') + '<div class="foot"><button class="btn plain" data-act="closemodal">Cancel</button><button class="btn" data-act="saveuser" data-id="' + u.id + '">Save</button></div>');
    }
    else if (act === "saveuser") {
      var p = { name: $id("eu_name").value, role: $id("eu_role").value, active: $id("eu_active").value === "1" }; if ($id("eu_pw").value) p.password = $id("eu_pw").value;
      api("PATCH", "/api/users/" + b.dataset.id, p).then(function () { closeModal(); toast("Saved"); viewTeam(); }).catch(function (x) { $id("me").innerHTML = '<div class="err">' + esc(x.message) + "</div>"; });
    }
    else if (act === "changepw") {
      api("POST", "/api/me/password", { current: $id("pc").value, next: $id("pn").value }).then(function () { $id("pc").value = ""; $id("pn").value = ""; $id("pe").innerHTML = ""; toast("Password changed"); }).catch(function (x) { $id("pe").innerHTML = '<div class="err">' + esc(x.message) + "</div>"; });
    }
  });

  /* ---------- router ---------- */
  function route() {
    if (!me) return;
    var parts = (location.hash.replace(/^#\/?/, "") || "clients").split("/");
    flushAll();
    if (parts[0] === "clients" && parts[1]) viewClient(parts[1], parts[2]);
    else { cur = null; if (parts[0] === "team") viewTeam(); else if (parts[0] === "account") viewAccount(); else viewClients(); }
    var main = document.getElementById("main"); if (main && parts[0] !== "clients") window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  api("GET", "/api/me").then(function (r) { me = r.user; route(); }).catch(function () { showLogin(); });
})();
