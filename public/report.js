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

  function section(tr, data, files, cl, c) {
    var d = data[tr] || {}, name = D.TRACKS[tr] ? D.TRACKS[tr].name : "Health check", html = "";
    if (tr === "health") {
      var a = d.answers || {}, ANS = { y: ["Yes", "ok"], n: ["No", "bad"], u: ["Not sure", "warn"] };
      return "<h2>Health check</h2><table><thead><tr><th>Question</th><th>Answer</th><th class=\"internal\">Notes</th></tr></thead><tbody>" + D.HEALTH.map(function (q, i) { var x = ANS[a[i]]; return "<tr><td>" + esc(q[0]) + "</td><td>" + (x ? '<span class="tag ' + x[1] + '">' + x[0] + "</span>" : '<span class="muted">Not answered</span>') + '</td><td class="internal note small">' + esc((d.notes || {})[i] || "") + "</td></tr>"; }).join("") + "</tbody></table>";
    }
    var st = stepsTable(tr, data, cl);
    if (tr === "access") html += kv([["Status", label(D.ACCESS, d.status, "none"), 1], ["Who set the Page up", { former: "A former employee", agency: "An agency or freelancer", developer: "The website developer", family: "A family member or friend" }[d.who] || ""], ["Their contact", d.contact], ["Page link or ID", d.page]]) + '<div class="internal">' + note(d.notes) + "</div>";
    if (tr === "verify") { var v = d.details || {}; html += kv([["Status", label(D.VERIFY, d.status, "not_started"), 1], ["Meta case or reference", d.ref], ["Submitted on", fmtDate(d.submitted)], ["Domain DNS TXT record", d.txt]]) + "<h3>Business details</h3>" + kv([["Legal business name", v.name], ["Address", v.addr], ["Phone", v.phone], ["Website", v.site], ["Work email", v.mail]]) + '<div class="internal">' + note(d.notes) + "</div>"; }
    if (tr === "whatsapp") html += kv([["Status", label(D.WA, d.status, "not_started"), 1], ["Display name status", label(D.DNS, d.dnstatus, "none"), 1], ["Quality rating", label(D.QUAL, d.quality, ""), 1], ["Messaging limit tier", d.tier], ["Display name", d.display], ["Legal business name", d.legal], ["Website", d.site], ["WhatsApp number", d.number]]) + nameCheck(d.display, d.legal || ((data.verify || {}).details || {}).name, d.site || ((data.verify || {}).details || {}).site) + '<div class="internal"><h3>Configuration (no secrets)</h3>' + kv([["Business portfolio ID", d.portfolioId], ["WhatsApp account ID", d.wabaId], ["Phone number ID", d.phoneId], ["Meta app ID", d.appId], ["Webhook URL", d.webhook], ["Token stored in", d.tokenWhere]]) + note(d.dnreason) + "</div>";
    if (tr === "hader") { var hp = d.portfolio != null && d.portfolio !== "" ? d.portfolio : ((data.verify || {}).details || {}).name, cmp = window.NameCheck ? window.NameCheck.compare(hp, d.wa) : { verdict: "none", text: "" };
      html += kv([["Status", label(D.HD, d.status, "not_started"), 1], ["Name on the business portfolio", hp], ["Name on WhatsApp", d.wa], ["WhatsApp number", c.whatsapp_number], ["Hader tenant", d.tenant], ["Connection to Hader", { not_connected: "Not connected", waiting: "Waiting for QR scan", connected: "Connected to Hader" + (d.connectedOn ? " on " + fmtDate(d.connectedOn) : ""), problem: "Problem" }[d.connection || "not_connected"]], ["Names compared", cmp.verdict === "none" ? "" : '<span class="tag ' + (cmp.verdict === "ok" ? "ok" : "bad") + '">' + (cmp.verdict === "ok" ? "Exact match" : "Does not match") + "</span> " + esc(cmp.text), 1]]) + '<div class="internal">' + note(d.notes) + "</div>"; }
    if (tr === "wname") html += kv([["Display name status", label(D.DNS, d.status, "none"), 1], ["Submitted on", fmtDate(d.submitted)], ["Display name", d.display], ["Legal business name", d.legal], ["Website", d.site], ["WhatsApp number", d.number]]) + nameCheck(d.display, d.legal, d.site) + '<div class="internal">' + note(d.notes) + "</div>";
    html += "<h3>Steps (" + st.done + " of " + st.total + " done)</h3>" + st.html + (D.TRACKS[tr].docs.length ? "<h3>Documents</h3>" + docsTable(tr, data, files) : "");
    if (tr === "access" && (d.tickets || []).length) html += '<div class="internal"><h3>Meta support ticket log</h3><table><thead><tr><th>Date</th><th>Channel</th><th>Ticket / case #</th><th>Outcome / next step</th></tr></thead><tbody>' + d.tickets.map(function (x) { return "<tr><td>" + esc(fmtDate(x.date)) + "</td><td>" + esc(x.channel || "") + "</td><td>" + esc(x.case || "") + "</td><td>" + esc(x.outcome || "") + "</td></tr>"; }).join("") + "</tbody></table></div>";
    return "<h2>" + esc(name) + "</h2>" + html;
  }

  var WHOLBL = { client: "Client", aligned: "Aligned", both: "Together" };
  function nextStep(tr, data) {
    var d = data[tr] || {}, steps = D.TRACKS[tr].steps, i, pick = -1;
    for (i = 0; i < steps.length; i++) if (sst(d, i) === "active") { pick = i; break; }
    if (pick < 0) for (i = 0; i < steps.length; i++) if (sst(d, i) === "todo") { pick = i; break; }
    return pick < 0 ? null : { n: pick + 1, t: steps[pick].t, who: WHOLBL[steps[pick].who], active: sst(d, pick) === "active" };
  }
  function statusFor(tr, data) { return tr === "access" ? label(D.ACCESS, (data.access || {}).status, "none") : tr === "verify" ? label(D.VERIFY, (data.verify || {}).status, "not_started") : tr === "whatsapp" ? label(D.WA, (data.whatsapp || {}).status, "not_started") : tr === "hader" ? label(D.HD, (data.hader || {}).status, "not_started") : label(D.DNS, (data.wname || {}).status, "none"); }
  function summarySheet(r, me) {
    var c = r.client, data = r.data || {}, procs = c.procedures || [], files = r.files || [], cl = data.client || {};
    var order = ["access", "verify", "whatsapp", "wname", "hader", "health"].filter(function (x) { return procs.indexOf(x) >= 0; });
    var rows = order.map(function (tr) {
      if (tr === "health") { var ans = (data.health || {}).answers || {}, n = Object.keys(ans).filter(function (k) { return ans[k]; }).length;
        return "<tr><td><b>Health check</b></td><td>" + (n ? (c.health_issues ? '<span class="tag bad">' + c.health_issues + " to fix</span>" : '<span class="tag ok">All good</span>') : '<span class="tag">Not checked</span>') + '</td><td><div class="pbar"><i data-w="' + Math.round(n / D.HEALTH.length * 100) + '"></i></div><span class="small">' + n + " of " + D.HEALTH.length + "</span></td><td>" + (n < D.HEALTH.length ? "Answer the remaining questions" : '<span class="muted">Complete</span>') + "</td><td></td></tr>"; }
      var s = stepsTable(tr, data, cl), nx = nextStep(tr, data), pct = s.total ? Math.round(s.done / s.total * 100) : 0;
      return "<tr><td><b>" + esc(D.TRACKS[tr].name) + "</b></td><td>" + statusFor(tr, data) + '</td><td><div class="pbar"><i data-w="' + pct + '"></i></div><span class="small">' + s.done + " of " + s.total + " steps</span></td><td>" + (nx ? "Step " + nx.n + ": " + esc(nx.t) : '<span class="tag ok">All steps done</span>') + "</td><td>" + (nx ? esc(nx.who) : "") + "</td></tr>";
    }).join("");
    // documents: still needed, per procedure
    var docs = order.filter(function (x) { return x !== "health" && D.TRACKS[x].docs.length; }).map(function (tr) {
      var d = data[tr] || {}, all = D.TRACKS[tr].docs, have = all.filter(function (x) { return (d.docs || {})[x[0]] === "have"; }).length, need = all.filter(function (x) { return (d.docs || {})[x[0]] !== "have"; });
      return "<p><b>" + esc(D.TRACKS[tr].name) + ":</b> " + have + " of " + all.length + " received" + (need.length ? '<br><span class="muted small">Still needed: ' + esc(need.slice(0, 3).map(function (x) { return x[1]; }).join("; ") + (need.length > 3 ? " and " + (need.length - 3) + " more" : "")) + "</span>" : "") + "</p>";
    }).join("");
    // key details
    var facts = [], a = data.access || {}, v = (data.verify || {}).details || {}, w = data.whatsapp || {}, wn = data.wname || {};
    if (procs.indexOf("access") >= 0) { facts.push(["Page", a.page]); facts.push(["Set up by", { former: "A former employee", agency: "An agency or freelancer", developer: "The website developer", family: "A family member or friend" }[a.who] || ""]); if ((a.tickets || []).length) facts.push(["Meta tickets", a.tickets.length + " logged"]); }
    if (procs.indexOf("verify") >= 0) { facts.push(["Legal name", v.name]); facts.push(["Meta reference", (data.verify || {}).ref]); }
    if (procs.indexOf("whatsapp") >= 0) { facts.push(["WhatsApp name", w.display]); facts.push(["Name in Meta", label(D.DNS, w.dnstatus, "none"), 1]); facts.push(["Quality / tier", [{ green: "Green", yellow: "Yellow", red: "Red" }[w.quality], w.tier].filter(Boolean).join(" / ")]); }
    if (procs.indexOf("hader") >= 0) { var hd = data.hader || {}, hc = window.NameCheck ? window.NameCheck.compare(hd.portfolio != null && hd.portfolio !== "" ? hd.portfolio : v.name, hd.wa).verdict : ""; facts.push(["Hader prerequisites", label(D.HD, hd.status, "not_started"), 1]); if (hc && hc !== "none") facts.push(["Name on WhatsApp", hc === "ok" ? "Exact match" : "Does not match the portfolio"]); }
    if (procs.indexOf("wname") >= 0) { facts.push(["Display name", wn.display]); facts.push(["Name status", label(D.DNS, wn.status, "none"), 1]); var vr = wn.display && window.NameCheck ? window.NameCheck.run(wn.display, wn.legal || v.name, wn.site || v.site).verdict : ""; if (vr && vr !== "none") facts.push(["Name pre-check", { ok: "Looks good", warn: "Check these", bad: "Likely to be rejected" }[vr]]); }
    var hq = procs.indexOf("health") >= 0 ? D.HEALTH.map(function (q, i) { return { q: q[0], a: ((data.health || {}).answers || {})[i] }; }).filter(function (x) { return x.a === "n" || x.a === "u"; }) : [];
    var act = (r.activity || []).slice(0, 3).map(function (x) { return "<tr><td class=\"small\">" + esc(fmtDate(x.at)) + "</td><td>" + esc(x.user || (/^Client/.test(x.text) ? "Client" : "System")) + '</td><td class="note">' + esc(x.text) + "</td></tr>"; }).join("");
    return '<header class="top"><img src="/assets/logo-light.svg" alt="ALIGNED"><div class="meta">One-page summary<br>Generated ' + esc(fmtTime(new Date())) + " by " + esc(me.name) + '<br><span class="internal">Confidential · Aligned internal</span></div></header>' +
      "<h1>" + esc(c.name) + '</h1><p class="sub">' + esc([c.holding_name && "Holding: " + c.holding_name, c.country, c.contact_name_eff, c.contact_role_eff, c.assigned_name && "Assigned to " + c.assigned_name].filter(Boolean).join(" · ")) + "</p>" +
      '<p class="line">' + [c.phone_eff && "Phone " + esc(c.phone_eff), c.whatsapp_number && "WhatsApp " + esc(c.whatsapp_number), c.email_eff && esc(c.email_eff), c.review_date && "Next review " + esc(fmtDate(c.review_date)), cl.submitted && "Client update sent " + esc(fmtDate(cl.submitted))].filter(Boolean).join(" &nbsp;·&nbsp; ") + "</p>" +
      (order.length ? '<h2>Where things stand</h2><table class="grid"><thead><tr><th>Procedure</th><th>Status</th><th>Progress</th><th>Next step</th><th>With</th></tr></thead><tbody>' + rows + "</tbody></table>" : '<p class="muted">No procedure chosen yet.</p>') +
      '<div class="cols"><div>' + (docs ? "<h2>Documents</h2>" + docs : "") + (hq.length ? "<h2>Health check: to look at</h2><ul class=\"ul\">" + hq.slice(0, 4).map(function (x) { return "<li>" + esc(x.q) + " <span class=\"tag " + (x.a === "n" ? "bad" : "warn") + "\">" + (x.a === "n" ? "No" : "Not sure") + "</span></li>"; }).join("") + "</ul>" : "") + '</div><div>' + (facts.length ? "<h2>Key details</h2>" + kv(facts) : "") + "</div></div>" +
      '<div class="internal">' + (c.notes ? "<h2>Notes</h2>" + note(c.notes.length > 260 ? c.notes.slice(0, 257) + "…" : c.notes) : "") + (act ? "<h2>Latest activity</h2><table><tbody>" + act + "</tbody></table>" : "") + "</div>" +
      '<div class="foot"><span>Aligned · Hazmieh, Beirut, Lebanon · aligned-tech.com</span><span>' + esc(c.name) + "</span></div>";
  }
  function fullSheet(r, me) {
    var c = r.client, data = r.data || {}, procs = c.procedures || [], files = r.files || [], cl = data.client || {};
    var order = ["access", "verify", "whatsapp", "wname", "hader", "health"].filter(function (x) { return procs.indexOf(x) >= 0; });
    var overview = order.map(function (tr) {
      if (tr === "health") { var n = Object.keys((data.health || {}).answers || {}).filter(function (k) { return data.health.answers[k]; }).length, bad = c.health_issues; return "<tr><td>Health check</td><td>" + (n ? (bad ? '<span class="tag bad">' + bad + " to fix</span>" : '<span class="tag ok">All good</span>') : '<span class="tag">Not checked</span>') + "</td><td>" + n + " of " + D.HEALTH.length + " answered</td></tr>"; }
      var s = stepsTable(tr, data, cl);
      return "<tr><td>" + esc(D.TRACKS[tr].name) + "</td><td>" + statusFor(tr, data) + "</td><td>" + s.done + " of " + s.total + " steps done</td></tr>";
    }).join("");
    var act = (r.activity || []).map(function (a) { return "<tr><td class=\"small\">" + esc(fmtTime(a.at)) + "</td><td>" + esc(a.user || (/^Client/.test(a.text) ? "Client" : "System")) + '</td><td class="note">' + esc(a.text) + "</td></tr>"; }).join("");
    return '<header class="top"><img src="/assets/logo-light.svg" alt="ALIGNED"><div class="meta">Client profile<br>Generated ' + esc(fmtTime(new Date())) + " by " + esc(me.name) + '<br><span class="internal">Confidential · Aligned internal</span></div></header>' +
      "<h1>" + esc(c.name) + '</h1><p class="sub">' + esc([c.country, c.contact_name_eff].filter(Boolean).join(" · ")) + "</p>" +
      "<h2>Client details</h2>" + kv([["Business name", c.name], ["Assigned to", c.assigned_name], ["Holding", c.holding_name], ["Contact person", c.contact_name_eff], ["Role", c.contact_role_eff], ["Phone", c.phone_eff], ["WhatsApp number", c.whatsapp_number], ["Email", c.email_eff], ["Country", c.country], ["Next review", fmtDate(c.review_date)], ["Legal name", (data.profile || {}).legal], ["Website", (data.profile || {}).website], ["Address", (data.profile || {}).address], ["Client update", cl.submitted ? "Sent " + fmtTime(cl.submitted) : ""]]) + (((data.profile || {}).contacts || []).length ? "<h3>Other contacts</h3><table><thead><tr><th>Name</th><th>Role</th><th>Phone</th><th>Email</th></tr></thead><tbody>" + data.profile.contacts.map(function (x) { return "<tr><td>" + esc(x.name || "") + "</td><td>" + esc(x.role || "") + '</td><td class="mono">' + esc(x.phone || "") + "</td><td>" + esc(x.email || "") + "</td></tr>"; }).join("") + "</tbody></table>" : "") + '<div class="internal">' + (c.notes ? "<h3>Notes</h3>" + note(c.notes) : "") + "</div>" +
      (order.length ? "<h2>Procedures</h2><table><thead><tr><th>Procedure</th><th>Status</th><th>Progress</th></tr></thead><tbody>" + overview + "</tbody></table>" : '<p class="muted">No procedure chosen yet.</p>') +
      order.map(function (tr) { return section(tr, data, files, cl, c); }).join("") +
      (files.length ? "<h2>Uploaded files</h2><table><thead><tr><th>File</th><th>For</th><th>Size</th><th>From</th><th>Added</th></tr></thead><tbody>" + files.map(function (f) { var p = f.doc.split(":"), dd = D.TRACKS[p[0]] && D.TRACKS[p[0]].docs.filter(function (x) { return x[0] === p[1]; })[0]; return "<tr><td>" + esc(f.name) + "</td><td>" + esc(dd ? dd[1] : f.doc) + "</td><td>" + fmtSize(f.size) + "</td><td>" + esc(f.user || (f.by_client ? "Client" : "")) + "</td><td class=\"small\">" + esc(fmtDate(f.at)) + "</td></tr>"; }).join("") + "</tbody></table><p class=\"muted small\">File contents are not included in this report.</p>" : "") +
      (act ? '<div class="internal"><h2>History</h2><table><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>' + act + "</tbody></table></div>" : "") +
      '<div class="foot"><span>Aligned · Hazmieh, Beirut, Lebanon · aligned-tech.com</span><span>' + esc(c.name) + "</span></div>";
  }
  var STATE = { view: /[?&]view=summary/.test(location.search) ? "summary" : "full", inc: true }, DATA = null;
  function paint() {
    var r = DATA.r, me = DATA.me, c = r.client;
    root.innerHTML = '<div class="bar"><a href="/#/clients/' + c.id + '/overview">← Back to the client</a><span class="grow"></span>' +
      '<label>Layout <select id="view"><option value="full"' + (STATE.view === "full" ? " selected" : "") + '>Full report</option><option value="summary"' + (STATE.view === "summary" ? " selected" : "") + '>One-page summary</option></select></label>' +
      '<label><input type="checkbox" id="inc"' + (STATE.inc ? " checked" : "") + '> Include internal notes and history</label><button id="go" type="button">Print / Save as PDF</button><small>In the print window, choose “Save as PDF”.</small></div>' +
      '<div class="sheet' + (STATE.view === "summary" ? " one" : "") + '" id="sheet">' + (STATE.view === "summary" ? summarySheet(r, me) : fullSheet(r, me)) + "</div>";
    document.querySelectorAll(".pbar i").forEach(function (i) { i.style.width = i.dataset.w + "%"; });
    document.body.classList.toggle("no-internal", !STATE.inc); document.body.classList.toggle("summary", STATE.view === "summary");
    document.title = (STATE.view === "summary" ? "Summary - " : "Client profile - ") + c.name;
    document.getElementById("inc").addEventListener("change", function (e) { STATE.inc = e.target.checked; document.body.classList.toggle("no-internal", !STATE.inc); });
    document.getElementById("view").addEventListener("change", function (e) { STATE.view = e.target.value; paint(); });
    document.getElementById("go").addEventListener("click", function () { window.print(); });
    fit();
  }
  function fit() {
    var s = document.getElementById("sheet"); if (!s) return; s.style.zoom = "";
    if (STATE.view !== "summary") return;
    var mm = 96 / 25.4, h = s.scrollHeight - 24 * mm, avail = (297 - 24) * mm - 16;
    if (h > avail) s.style.zoom = String(Math.max(0.6, avail / h));
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  // Safety net: if a one-page summary is too tall for A4, shrink it to fit while printing.
  window.addEventListener("beforeprint", function () {
    var s = document.getElementById("sheet"); if (!s || STATE.view !== "summary") return; s.style.zoom = ""; 
    var pad = 2 * 16 * 96 / 25.4, avail = (297 - 24) * 96 / 25.4, h = s.scrollHeight - pad; if (h > avail) s.style.zoom = String(Math.max(0.55, avail / h));
  });
  window.addEventListener("afterprint", function () { var s = document.getElementById("sheet"); if (s) s.style.zoom = ""; });
  function render(r, me) { DATA = { r: r, me: me }; paint(); }

  if (!id || !D) { root.innerHTML = '<p class="err">This report can’t be opened.</p>'; return; }
  function get(path) { return fetch(path, { headers: { "X-Requested-With": "aligned" } }).then(function (r) { if (r.status === 401) { var e = new Error("auth"); e.auth = true; throw e; } return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Failed"); return j; }); }); }
  Promise.all([get("/api/clients/" + id), get("/api/me")]).then(function (x) { render(x[0], x[1].user); if (/[?&]print=1/.test(location.search)) setTimeout(function () { window.print(); }, 400); })
    .catch(function (e) { root.innerHTML = e.auth ? '<p class="err">Please <a href="/">sign in</a> first, then open the report again.</p>' : '<p class="err">' + esc(e.message) + "</p>"; });
})();
