(function () {
  "use strict";
  var D = window.PortalDefs, root = document.getElementById("root"), id = (location.pathname.match(/\/report\/(\d+)/) || [])[1];
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmtDate(d) { if (!d) return ""; var x = new Date(String(d).length === 10 ? d + "T00:00:00" : d); return isNaN(x) ? "" : x.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); }
  function fmtTime(d) { var x = new Date(d); return isNaN(x) ? "" : x.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
  function fmtSize(n) { return n < 1024 ? n + " B" : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
  function label(list, v, def) { var x = list.filter(function (a) { return a[0] === (v == null || v === "" ? def : v); })[0] || list[0]; return '<span class="tag ' + (x[2] === "none" ? "" : x[2]) + '">' + esc(x[1]) + "</span>"; }
  function kv(rows) { var r = rows.filter(function (x) { return x[1] != null && String(x[1]).trim() !== ""; }); return r.length ? '<dl class="kv">' + r.map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + (x[2] ? x[1] : esc(x[1])) + "</dd>"; }).join("") + "</dl>" : '<p class="muted small">Nothing entered.</p>'; }
  function note(txt) { return txt ? '<div class="note">' + esc(txt) + "</div>" : ""; }
  var STEP = { todo: ["To do", ""], active: ["In progress", "warn"], done: ["Done", "ok"], skip: ["Skipped", ""] };
  var DOCS = { need: ["Needed", "bad"], requested: ["Requested", "warn"], have: ["Have it", "ok"] };
  function sst(d, i) { var v = ((d || {}).steps || {})[i]; return v === true ? "done" : v === "active" || v === "done" || v === "skip" ? v : "todo"; }

  function stepsTable(tr, data, cdata) {
    var d = data[tr] || {}, steps = D.TRACKS[tr].steps, done = 0, total = 0;
    var rows = steps.map(function (s, i) { var st = sst(d, i); if (st !== "skip") total++; if (st === "done") done++; var cs = (((cdata || {}).steps || {})[tr] || {})[i];
      return "<tr><td>" + (i + 1) + "</td><td>" + esc(s.t) + '</td><td class="small">' + esc(D.WHO[s.who][0].replace(" does this", "")) + '</td><td><span class="tag ' + STEP[st][1] + '">' + STEP[st][0] + "</span>" + (cs ? ' <span class="tag info">Client says done</span>' : "") + '</td><td class="internal note small">' + esc(((d.stepnotes || {})[i]) || "") + "</td></tr>"; }).join("");
    return { done: done, total: total, html: '<table><thead><tr><th>#</th><th>Step</th><th>Who</th><th>Status</th><th class="internal">Notes</th></tr></thead><tbody>' + rows + "</tbody></table>" };
  }
  function docsTable(tr, data, files) {
    var d = data[tr] || {}, docs = D.TRACKS[tr].docs;
    return '<table><thead><tr><th>Document</th><th>Status</th><th>Files</th><th class="internal">Note</th></tr></thead><tbody>' + docs.map(function (x) {
      var st = (d.docs || {})[x[0]] || "need", fl = files.filter(function (f) { return f.doc === tr + ":" + x[0]; });
      return "<tr><td>" + esc(x[1]) + '</td><td><span class="tag ' + DOCS[st][1] + '">' + DOCS[st][0] + "</span></td><td>" + (fl.length ? '<ul class="ul">' + fl.map(function (f) { return "<li>" + esc(f.name) + ' <span class="muted small">(' + fmtSize(f.size) + (f.by_client ? ", from client" : "") + ")</span></li>"; }).join("") + "</ul>" : '<span class="muted">None</span>') + '</td><td class="internal note small">' + esc((d.docnotes || {})[x[0]] || "") + "</td></tr>";
    }).join("") + "</tbody></table>";
  }
  function nameCheck(display, legal, site) {
    if (!display || !window.NameCheck) return "";
    var r = window.NameCheck.run(display, legal, site), v = { ok: "Looks good", warn: "Check these", bad: "Likely to be rejected", none: "" }[r.verdict];
    return '<h3>Display name pre-check</h3><p><span class="tag ' + ({ ok: "ok", warn: "warn", bad: "bad" }[r.verdict] || "") + '">' + v + '</span></p><ul class="ul">' + r.items.map(function (i) { return "<li>" + esc(i.text) + "</li>"; }).join("") + '</ul><p class="muted small">A pre-check from common display name rules. Meta makes the final decision.</p>';
  }

  function section(tr, data, files, cl) {
    var d = data[tr] || {}, name = D.TRACKS[tr] ? D.TRACKS[tr].name : "Health check", html = "";
    if (tr === "health") {
      var a = d.answers || {}, ANS = { y: ["Yes", "ok"], n: ["No", "bad"], u: ["Not sure", "warn"] };
      return "<h2>Health check</h2><table><thead><tr><th>Question</th><th>Answer</th><th class=\"internal\">Notes</th></tr></thead><tbody>" + D.HEALTH.map(function (q, i) { var x = ANS[a[i]]; return "<tr><td>" + esc(q[0]) + "</td><td>" + (x ? '<span class="tag ' + x[1] + '">' + x[0] + "</span>" : '<span class="muted">Not answered</span>') + '</td><td class="internal note small">' + esc((d.notes || {})[i] || "") + "</td></tr>"; }).join("") + "</tbody></table>";
    }
    var st = stepsTable(tr, data, cl);
    if (tr === "access") html += kv([["Status", label(D.ACCESS, d.status, "none"), 1], ["Who set the Page up", { former: "A former employee", agency: "An agency or freelancer", developer: "The website developer", family: "A family member or friend" }[d.who] || ""], ["Their contact", d.contact], ["Page link or ID", d.page]]) + '<div class="internal">' + note(d.notes) + "</div>";
    if (tr === "verify") { var v = d.details || {}; html += kv([["Status", label(D.VERIFY, d.status, "not_started"), 1], ["Meta case or reference", d.ref], ["Submitted on", fmtDate(d.submitted)], ["Domain DNS TXT record", d.txt]]) + "<h3>Business details</h3>" + kv([["Legal business name", v.name], ["Address", v.addr], ["Phone", v.phone], ["Website", v.site], ["Work email", v.mail]]) + '<div class="internal">' + note(d.notes) + "</div>"; }
    if (tr === "whatsapp") html += kv([["Status", label(D.WA, d.status, "not_started"), 1], ["Display name status", label(D.DNS, d.dnstatus, "none"), 1], ["Quality rating", label(D.QUAL, d.quality, ""), 1], ["Messaging limit tier", d.tier], ["Display name", d.display], ["Legal business name", d.legal], ["Website", d.site], ["WhatsApp number", d.number]]) + nameCheck(d.display, d.legal || ((data.verify || {}).details || {}).name, d.site || ((data.verify || {}).details || {}).site) + '<div class="internal"><h3>Configuration (no secrets)</h3>' + kv([["Business portfolio ID", d.portfolioId], ["WhatsApp account ID", d.wabaId], ["Phone number ID", d.phoneId], ["Meta app ID", d.appId], ["Webhook URL", d.webhook], ["Token stored in", d.tokenWhere]]) + note(d.dnreason) + "</div>";
    if (tr === "wname") html += kv([["Display name status", label(D.DNS, d.status, "none"), 1], ["Submitted on", fmtDate(d.submitted)], ["Display name", d.display], ["Legal business name", d.legal], ["Website", d.site], ["WhatsApp number", d.number]]) + nameCheck(d.display, d.legal, d.site) + '<div class="internal">' + note(d.notes) + "</div>";
    html += "<h3>Steps (" + st.done + " of " + st.total + " done)</h3>" + st.html + "<h3>Documents</h3>" + docsTable(tr, data, files);
    if (tr === "access" && (d.tickets || []).length) html += '<div class="internal"><h3>Meta support ticket log</h3><table><thead><tr><th>Date</th><th>Channel</th><th>Ticket / case #</th><th>Outcome / next step</th></tr></thead><tbody>' + d.tickets.map(function (x) { return "<tr><td>" + esc(fmtDate(x.date)) + "</td><td>" + esc(x.channel || "") + "</td><td>" + esc(x.case || "") + "</td><td>" + esc(x.outcome || "") + "</td></tr>"; }).join("") + "</tbody></table></div>";
    return "<h2>" + esc(name) + "</h2>" + html;
  }

  function render(r, me) {
    var c = r.client, data = r.data || {}, procs = c.procedures || [], files = r.files || [], cl = data.client || {};
    var order = ["access", "verify", "whatsapp", "wname", "health"].filter(function (x) { return procs.indexOf(x) >= 0; });
    var overview = order.map(function (tr) {
      if (tr === "health") { var n = Object.keys((data.health || {}).answers || {}).filter(function (k) { return data.health.answers[k]; }).length, bad = c.health_issues; return "<tr><td>Health check</td><td>" + (n ? (bad ? '<span class="tag bad">' + bad + " to fix</span>" : '<span class="tag ok">All good</span>') : '<span class="tag">Not checked</span>') + "</td><td>" + n + " of " + D.HEALTH.length + " answered</td></tr>"; }
      var s = stepsTable(tr, data, cl), status = tr === "access" ? label(D.ACCESS, (data.access || {}).status, "none") : tr === "verify" ? label(D.VERIFY, (data.verify || {}).status, "not_started") : tr === "whatsapp" ? label(D.WA, (data.whatsapp || {}).status, "not_started") : label(D.DNS, (data.wname || {}).status, "none");
      return "<tr><td>" + esc(D.TRACKS[tr].name) + "</td><td>" + status + "</td><td>" + s.done + " of " + s.total + " steps done</td></tr>";
    }).join("");
    var act = (r.activity || []).map(function (a) { return "<tr><td class=\"small\">" + esc(fmtTime(a.at)) + "</td><td>" + esc(a.user || (/^Client/.test(a.text) ? "Client" : "System")) + '</td><td class="note">' + esc(a.text) + "</td></tr>"; }).join("");
    root.innerHTML = '<div class="bar"><a href="/#/clients/' + c.id + '/overview">← Back to the client</a><span class="grow"></span><label><input type="checkbox" id="inc" checked> Include internal notes and history</label><button id="go" type="button">Print / Save as PDF</button><small>In the print window, choose “Save as PDF”.</small></div>' +
      '<div class="sheet"><header class="top"><img src="/assets/logo-light.svg" alt="ALIGNED"><div class="meta">Client profile<br>Generated ' + esc(fmtTime(new Date())) + " by " + esc(me.name) + '<br><span class="internal">Confidential · Aligned internal</span></div></header>' +
      "<h1>" + esc(c.name) + '</h1><p class="sub">' + esc([c.country, c.contact_name].filter(Boolean).join(" · ")) + "</p>" +
      "<h2>Client details</h2>" + kv([["Business name", c.name], ["Contact person", c.contact_name], ["Role", c.contact_role], ["Phone", c.phone], ["Email", c.email], ["Country", c.country], ["Next review", fmtDate(c.review_date)], ["Client update", cl.submitted ? "Sent " + fmtTime(cl.submitted) : ""]]) + '<div class="internal">' + (c.notes ? "<h3>Notes</h3>" + note(c.notes) : "") + "</div>" +
      (order.length ? "<h2>Procedures</h2><table><thead><tr><th>Procedure</th><th>Status</th><th>Progress</th></tr></thead><tbody>" + overview + "</tbody></table>" : '<p class="muted">No procedure chosen yet.</p>') +
      order.map(function (tr) { return section(tr, data, files, cl); }).join("") +
      (files.length ? "<h2>Uploaded files</h2><table><thead><tr><th>File</th><th>For</th><th>Size</th><th>From</th><th>Added</th></tr></thead><tbody>" + files.map(function (f) { var p = f.doc.split(":"), dd = D.TRACKS[p[0]] && D.TRACKS[p[0]].docs.filter(function (x) { return x[0] === p[1]; })[0]; return "<tr><td>" + esc(f.name) + "</td><td>" + esc(dd ? dd[1] : f.doc) + "</td><td>" + fmtSize(f.size) + "</td><td>" + esc(f.user || (f.by_client ? "Client" : "")) + "</td><td class=\"small\">" + esc(fmtDate(f.at)) + "</td></tr>"; }).join("") + "</tbody></table><p class=\"muted small\">File contents are not included in this report.</p>" : "") +
      (act ? '<div class="internal"><h2>History</h2><table><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>' + act + "</tbody></table></div>" : "") +
      '<div class="foot"><span>Aligned · Hazmieh, Beirut, Lebanon · aligned-tech.com</span><span>' + esc(c.name) + "</span></div></div>";
    document.title = "Client profile - " + c.name;
    var inc = document.getElementById("inc"); inc.addEventListener("change", function () { document.body.classList.toggle("no-internal", !inc.checked); });
    document.getElementById("go").addEventListener("click", function () { window.print(); });
  }

  if (!id || !D) { root.innerHTML = '<p class="err">This report can’t be opened.</p>'; return; }
  function get(path) { return fetch(path, { headers: { "X-Requested-With": "aligned" } }).then(function (r) { if (r.status === 401) { var e = new Error("auth"); e.auth = true; throw e; } return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Failed"); return j; }); }); }
  Promise.all([get("/api/clients/" + id), get("/api/me")]).then(function (x) { render(x[0], x[1].user); if (/[?&]print=1/.test(location.search)) setTimeout(function () { window.print(); }, 400); })
    .catch(function (e) { root.innerHTML = e.auth ? '<p class="err">Please <a href="/">sign in</a> first, then open the report again.</p>' : '<p class="err">' + esc(e.message) + "</p>"; });
})();
