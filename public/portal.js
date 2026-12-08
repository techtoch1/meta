(function () {
  "use strict";
  var root = document.getElementById("root"), modal = document.getElementById("modal"), toastEl = document.getElementById("toast");
  var me = null, cur = null, saveT = {}, dirty = {};

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ic(n, c) { return '<svg class="' + (c || "ic") + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }
  function toast(t) { toastEl.textContent = t; toastEl.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.hidden = true; }, 2600); }
  var appVer = null;
  function checkVer(r) { var v = r.headers.get("X-App-Version"); if (!v) return; if (appVer === null) appVer = v; else if (v !== appVer) { if (!Object.keys(dirty).length) location.reload(); } }
  function api(method, path, body) {
    return fetch(path, { method: method, headers: { "Content-Type": "application/json", "X-Requested-With": "aligned" }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { checkVer(r); return r.json().catch(function () { return {}; }).then(function (j) {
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
  var WA = [["not_started", "Not started", "none"], ["preparing", "Preparing", "warn"], ["number", "Number registered", "info"], ["review", "Display name in review", "info"], ["live", "Live", "ok"], ["problem", "Needs attention", "bad"]];
  var DNS = [["none", "Name not submitted", "none"], ["review", "Name in review", "warn"], ["approved", "Name approved", "ok"], ["rejected", "Name rejected", "bad"]];
  var HD = [["not_started", "Not started", "none"], ["checking", "Checking prerequisites", "warn"], ["ready", "Ready to connect", "info"], ["connected", "Connected to Hader", "ok"], ["blocked", "Blocked", "bad"]];
  var HCON = [["not_connected", "Not connected", "none"], ["waiting", "Waiting for QR scan", "warn"], ["connected", "Connected to Hader", "ok"], ["problem", "Problem", "bad"]];
  var QUAL = [["", "Not known", "none"], ["green", "Green (high)", "ok"], ["yellow", "Yellow (medium)", "warn"], ["red", "Red (low)", "bad"]];
  function chip(list, v) { var x = list.filter(function (a) { return a[0] === v; })[0] || list[0]; return '<span class="chip ' + x[2] + '">' + esc(x[1]) + "</span>"; }
  function opts(list, v) { return list.map(function (a) { return '<option value="' + a[0] + '"' + (a[0] === v ? " selected" : "") + ">" + esc(a[1]) + "</option>"; }).join(""); }

  var WHO = { client: ["Client does this", "info"], aligned: ["Aligned does this", "none"], both: ["Together", "warn"] };
  var BS = "https://business.facebook.com/settings", HELP = "https://www.facebook.com/business/help";
  var WHOSET = { former: "a former employee", agency: "an agency or freelancer", developer: "our website developer", family: "a family member or friend" };
  function ctx() { var c = cur.client, a = cur.data.access || {}; return { client: c.name, contact: c.contact_name_eff || c.contact_name, page: a.page, who: WHOSET[a.who] || "someone outside our team" }; }
  var TRACKS = {
    access: { name: "Access recovery", list: ACCESS,
      docs: [],
      steps: [
        { t: "Write down the client’s Page details", who: "aligned", why: "The Page name, its web address (the link shown in the browser) and, if you can find it, the Page ID. Enter the link or ID in “Page link or ID” above." },
        { t: "Try to find who the current admin is", who: "both", why: "Ask the client’s former staff, old agencies and web developer. Search the client’s company email for old messages from facebookmail.com about Page roles.", path: ["Page", "About", "Page transparency"] },
        { t: "Try asking for access first", who: "both", why: "Send a request from the client’s own business account. Any active admin receives it.", path: ["Business settings", "Accounts", "Pages", "Add", "Request access"], link: ["Open Business Settings", BS],
          tpl: function (x) { return "Hi [their name],\n\nWe are getting full control of " + x.client + "’s Facebook and Instagram business pages" + (x.page ? " (" + x.page + ")" : "") + ", which " + x.who + " set up. Could you please:\n\n1. Open the Page and go to Settings, then Page access.\n2. Add [name of the person who will manage it] with full control.\n3. Tell us once it’s done.\n\nThank you."; } },
        { t: "Prepare the owner’s Facebook profile", who: "client", why: "The claim must come from the owner or an authorised person, with their real name, two-step login on, and no restrictions. Aligned can prepare everything, but we can’t submit it for the client: Meta only accepts it from the owner or an authorised person." },
        { t: "Submit the claim to Meta support", who: "client", why: "Include the client’s IDs and a short explanation of what happened. Use the message below, sent by the claimant from their own profile.", link: ["Open Meta Business Help Centre", HELP],
          tpl: function (x) { return "Hello,\n\nI am the [owner / authorised representative] of " + x.client + ". The Facebook Page " + (x.page || "[Page link]") + " was set up by " + x.who + " who no longer works with us (left in [month and year]). We can’t reach them, and nobody at our company has admin access any more.\n\nPlease give my profile ([link to my Facebook profile]) admin access to the Page.\n\nThank you,\n[Name]\n" + x.client; } },
        { t: "Follow up until it is resolved", who: "aligned", why: "Tickets are often closed automatically. Reopen them, and keep a note of every ticket number and date in the log below." },
        { t: "Lock it down once the client is back in", who: "both", why: "Add a backup admin, turn on two-step login, and move the Page into the client’s own business account. Then run the Health check tab.", path: ["Business settings", "People", "Add"], link: ["Open Business Settings", BS], tab: ["health", "Open the Health check"] }
      ] },
    verify: { name: "Verification", list: VERIFY,
      docs: [["vreg", "Commercial registration", "Shows the client’s legal business name.", "building"], ["vbill", "A recent utility bill or bank statement", "Shows the client’s business name and address.", "doc"], ["vphone", "A phone number in the business’s name", "One that can receive a call or text.", "phone"], ["vsite", "A website with the client’s business name and contact details", "It should look like a real business.", "globe"], ["vmail", "A work email on the client’s website address", "For example name@clientcompany.com.", "mail"]],
      steps: [
        { t: "Gather the client’s business papers", who: "client", why: "Collect these before you start. It saves a lot of time.", docs: ["vreg", "vbill", "vphone", "vsite", "vmail"] },
        { t: "Make every detail match exactly", who: "both", why: "The most common reason Meta says no is a small difference between documents. Fill in the card below, then use these exact words everywhere." },
        { t: "Connect the client’s website address to their business account", who: "aligned", why: "This proves the website belongs to the client. It needs a small DNS text record added to the client’s website settings. Aligned can do this. Note the record in “Domain DNS TXT record” above.", path: ["Business settings", "Brand safety", "Domains", "Add"], link: ["Open Business Settings", BS] },
        { t: "Start the verification", who: "both", why: "Meta walks through uploading the client’s papers. Take your time and type the details exactly as on the documents.", path: ["Business settings", "Security Center", "Start verification"], link: ["Open Business Settings", BS] },
        { t: "Wait for Meta’s answer", who: "aligned", why: "Meta replies by email. It often takes a few days, sometimes longer. Check the spam folder. If it says no, don’t panic: fix the mismatch it mentions and try again. Then set the status above." }
      ] },
    whatsapp: { name: "WhatsApp API", list: WA,
      docs: [["wname", "Evidence of the display name", "A website, social page or registration that shows the name exactly as it will appear.", "globe"], ["wopt", "Opt-in proof", "How customers agree to receive messages, for example a form, a checkbox or a QR code flow.", "doc"], ["wlogo", "Profile photo", "The business logo as a square image.", "building"]],
      steps: [
        { t: "Confirm the business is verified in Meta", who: "both", why: "Messaging limits and the official display name process depend on a verified business. If it isn’t verified yet, run the Verification procedure first.", path: ["Business settings", "Security Center"], link: ["Open Business Settings", BS] },
        { t: "Choose the display name and check it", who: "both", why: "Meta reviews the display name against its guidelines, and a rejected name delays everything. Run the display name check above before submitting.", docs: ["wname"] },
        { t: "Create the WhatsApp Business account", who: "aligned", why: "Create it inside the client’s own business account, so the client owns it.", path: ["Business settings", "Accounts", "WhatsApp accounts", "Add"], link: ["Open Business Settings", BS] },
        { t: "Add and verify the phone number", who: "both", why: "Use a number that can receive an SMS or a voice call. A number already in use on WhatsApp usually has to be disconnected from it first. Meta sends a one-time code, so the client may need to read it out.", path: ["WhatsApp Manager", "Phone numbers", "Add phone number"], link: ["Open Business Settings", BS] },
        { t: "Submit the display name for review", who: "aligned", why: "Meta reviews the name, usually within a few days. Record the result in the display name status above." },
        { t: "Create the Meta app and connect it to the WhatsApp account", who: "aligned", why: "A Business-type app with the WhatsApp product lets messages be sent and received through the API.", path: ["Meta for Developers", "Create app", "Business", "Add WhatsApp"], link: ["Open Meta for Developers", "https://developers.facebook.com/apps"] },
        { t: "Create a system user and an access token", who: "aligned", why: "Generate the token for a system user with the WhatsApp messaging and management permissions. Never paste the token into chat, email or this portal: keep it in the password manager and note where below.", path: ["Business settings", "Users", "System users", "Add", "Generate token"], link: ["Open Business Settings", BS] },
        { t: "Set up the webhook", who: "aligned", why: "Enter the callback URL and verify token in the app, then subscribe to the messages field.", path: ["App dashboard", "WhatsApp", "Configuration", "Webhook"], link: ["Open Meta for Developers", "https://developers.facebook.com/apps"] },
        { t: "Add a payment method to the WhatsApp account", who: "client", why: "Conversations are billed to the WhatsApp account. The client adds their own card in Meta. Never collect card details yourself.", path: ["WhatsApp Manager", "Payment methods"], link: ["Open Business Settings", BS] },
        { t: "Create message templates and send a test", who: "aligned", why: "Templates are needed to message customers first, and each customer must have agreed to receive messages. Send and receive a test message, then record the quality rating and messaging limit above.", docs: ["wopt", "wlogo"] }
      ] }
  };
  TRACKS.wname = { name: "WhatsApp name verification", list: DNS,
    docs: [["nproof", "Evidence of the display name", "A website, social page or registration that shows the name exactly as it will appear.", "globe"]],
    steps: [
      { t: "Check the business is verified in Meta", who: "both", why: "Display name approval and messaging limits usually go more smoothly with a verified business. If it isn’t verified yet, run the Verification procedure too.", path: ["Business settings", "Security Center"], link: ["Open Business Settings", BS] },
      { t: "Choose the display name and run the check", who: "both", why: "Use the display name check above. It should be the business’s real name, written the way it appears on its website." },
      { t: "Gather evidence that the name matches the business", who: "client", why: "Meta compares the name with the business’s public presence. Upload a website page, social page or registration that shows the name exactly as it will appear.", docs: ["nproof"] },
      { t: "Submit the name for review in WhatsApp Manager", who: "aligned", why: "Submit it on the phone number in the client’s WhatsApp account.", path: ["WhatsApp Manager", "Phone numbers", "Display name"], link: ["Open Business Settings", BS] },
      { t: "Record Meta’s decision", who: "aligned", why: "Meta replies in WhatsApp Manager and by email, usually within a few days. Set the display name status above." },
      { t: "If it is rejected, fix it and resubmit", who: "both", why: "Use the reason Meta gives. Adjust the name or the evidence, run the check again, then resubmit." }
    ] };
  TRACKS.hader = { name: "Hader onboarding prerequisites", list: HD, docs: [],
    steps: [
      { t: "Confirm the user has full access to the business portfolio", who: "both", why: "The person doing the onboarding must have full access (admin) to the client’s business portfolio. In People, their name must show full control. If they don’t have it, run Access recovery first.", path: ["Business settings", "Users", "People"], link: ["Open Business Settings", BS] },
      { t: "Confirm the exact same business name is used on WhatsApp", who: "both", why: "The business name on WhatsApp must be exactly the same as the business name on the business portfolio: the same spelling, spacing, capital letters and punctuation. Enter both names above to check." },
      { t: "Create the Hader tenant", who: "aligned", why: "Create the client’s own tenant (workspace) in Hader, using the business name exactly as confirmed in the previous step. Note the tenant name or link above." },
      { t: "Scan the QR code on their WhatsApp", who: "both", why: "This connects the client’s WhatsApp to Hader. In Hader, open the tenant’s WhatsApp connection and show the QR code. On the client’s phone, open WhatsApp, go to Linked devices, and scan it. Do this together on a call or in person.", path: ["Client’s phone", "WhatsApp", "Linked devices", "Link a device"] }
    ] };
  var openSteps = {}, pendingLog = {}, curTab = "overview";
  function sst(tr, i) { var v = ((cur.data[tr] || {}).steps || {})[i]; if (v === true) return "done"; return v === "active" || v === "done" || v === "skip" ? v : "todo"; }
  function dst(tr, id) { var v = ((cur.data[tr] || {}).docs || {})[id]; return v === "have" || v === "requested" ? v : "need"; }
  var STCHIP = { todo: ["To do", "none"], active: ["In progress", "warn"], done: ["Done", "ok"], skip: ["Skipped", "none"] };
  var DCHIP = { need: ["Needed", "bad"], requested: ["Requested", "warn"], have: ["Have it", "ok"] };
  function docDef(tr, id) { return TRACKS[tr].docs.filter(function (d) { return d[0] === id; })[0]; }
  function docSeg(tr, id) { var v = dst(tr, id), n = "d_" + tr + id; return '<div class="seg" role="radiogroup" aria-label="Status of ' + esc(docDef(tr, id)[1]) + '">' + [["need", "Needed", "n"], ["requested", "Requested", "u"], ["have", "Have it", "y"]].map(function (o) { return '<input type="radio" id="' + n + o[0] + '" name="' + n + '" data-s="' + tr + '" data-k="docs.' + id + '" value="' + o[0] + '"' + (v === o[0] ? " checked" : "") + '><label class="' + o[2] + '" for="' + n + o[0] + '">' + o[1] + "</label>"; }).join("") + "</div>"; }
  function fmtSize(n) { return n < 1024 ? n + " B" : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
  function filesFor(tr, id) { return (cur.files || []).filter(function (f) { return f.doc === tr + ":" + id; }); }
  function docRow(tr, id) {
    var d = docDef(tr, id), fl = filesFor(tr, id), have = dst(tr, id) === "have";
    var files = fl.length ? '<ul class="files">' + fl.map(function (f) { return '<li><a href="/api/files/' + f.id + '" download>' + esc(f.name) + '</a><span class="muted small">' + fmtSize(f.size) + " · " + esc(f.user || (f.by_client ? "Client" : "")) + " · " + ago(f.at) + '</span><button class="btn plain sm" type="button" data-act="delfile" data-id="' + f.id + '" aria-label="Delete ' + esc(f.name) + '">' + ic("x", "ic s") + "</button></li>"; }).join("") + "</ul>" : "";
    return '<div class="docrow' + (have ? " have" : "") + '"><span class="dicon">' + ic(d[3] || "doc", "ic l") + '</span><div class="dmain"><div class="t">' + esc(d[1]) + '</div><div class="d">' + esc(d[2]) + "</div>" + files + '<div class="docactions"><button class="btn ghost sm" type="button" data-act="pickfile" data-track="' + tr + '" data-doc="' + id + '">' + ic("plus", "ic s") + "Upload file</button>" +
      '<input type="text" class="docnote" aria-label="Note for ' + esc(d[1]) + '" placeholder="Note (optional)" data-s="' + tr + '" data-k="docnotes.' + id + '" value="' + esc(getPath(cur.data[tr] || {}, "docnotes." + id) || "") + '"></div></div>' + docSeg(tr, id) + "</div>";
  }
  function stepCard(tr, i) {
    var s = TRACKS[tr].steps[i], st = sst(tr, i), key = tr + i, open = openSteps[key] !== undefined ? openSteps[key] : st === "active", w = WHO[s.who];
    var body = '<p>' + esc(s.why) + "</p>";
    if (s.path) body += '<div class="path">' + s.path.map(function (p, j) { return (j ? '<svg class="ic s" aria-hidden="true"><use href="#i-chev"/></svg>' : "") + "<span>" + esc(p) + "</span>"; }).join("") + "</div>";
    var links = ""; if (s.link) links += '<a class="btn ghost sm" href="' + esc(s.link[1]) + '" target="_blank" rel="noopener">' + esc(s.link[0]) + " " + ic("ext", "ic s") + "</a> ";
    if (s.tab) links += '<a class="btn plain sm" href="#/clients/' + cur.client.id + "/" + s.tab[0] + '">' + esc(s.tab[1]) + "</a> ";
    links += '<button class="btn plain sm" type="button" data-act="copystep" data-track="' + tr + '" data-i="' + i + '">Copy client link to this step</button>'; if (links) body += '<p class="linkrow">' + links + "</p>";
    if (s.tpl) body += '<h4>Message to send (edit the [brackets])</h4><div class="msg" id="tpl_' + key + '">' + esc(s.tpl(ctx())) + '</div><p><button class="btn ghost sm" data-act="copyel" data-el="tpl_' + key + '">Copy message</button></p>';
    if (s.docs && s.docs.length) body += "<h4>Documents needed for this step</h4>" + s.docs.map(function (id) { return docRow(tr, id); }).join("");
    body += '<div class="field"><label for="sn_' + key + '">Notes for this step</label><textarea id="sn_' + key + '" data-s="' + tr + '" data-k="stepnotes.' + i + '">' + esc(getPath(cur.data[tr] || {}, "stepnotes." + i) || "") + "</textarea></div>";
    function bt(cls, to, label) { return '<button class="btn ' + cls + ' sm" data-act="stepset" data-track="' + tr + '" data-i="' + i + '" data-to="' + to + '">' + label + "</button>"; }
    var prim = st === "todo" ? bt("", "active", "Start step") : st === "active" ? bt("", "done", ic("check", "ic s") + "Mark done") : bt("plain", "todo", "Reopen");
    var sec = st === "todo" ? bt("plain", "skip", "Skip this step") : st === "active" ? bt("plain", "todo", "Back to to do") : "";
    return '<div class="stepcard ' + st + '" id="sc_' + key + '"><div class="sh"><button type="button" class="sbtn" data-act="togglestep" data-key="' + key + '" aria-expanded="' + open + '"><span class="num">' + (st === "done" ? ic("check", "ic s") : st === "skip" ? "–" : i + 1) + '</span><span class="tt">' + esc(s.t) + '</span></button><span class="chip ' + w[1] + ' who">' + w[0] + '</span><span class="chip ' + STCHIP[st][1] + '">' + STCHIP[st][0] + "</span>" + (((((cur.data.client || {}).steps || {})[tr] || {})[i]) ? '<span class="chip info">Client says done</span>' : "") + prim + "</div>" +
      '<div class="sb" ' + (open ? "" : "hidden") + ">" + body + (sec ? '<div class="sact">' + sec + "</div>" : "") + "</div></div>";
  }
  function progress(tr) {
    var n = TRACKS[tr].steps.length, skip = 0, done = 0, nodes = ""; for (var i = 0; i < n; i++) { var s = sst(tr, i); if (s === "skip") skip++; if (s === "done") done++; }
    var tot = n - skip, cur1 = -1; for (var j = 0; j < n; j++) { if (sst(tr, j) === "active") { cur1 = j; break; } } if (cur1 < 0) for (var k = 0; k < n; k++) { if (sst(tr, k) === "todo") { cur1 = k; break; } }
    for (var m = 0; m < n; m++) { var sm = sst(tr, m); nodes += (m ? '<span class="wfl ' + (sst(tr, m - 1) === "done" ? "done" : "") + '"></span>' : "") + '<button type="button" class="wfn ' + sm + (m === cur1 ? " here" : "") + '" data-act="gostep" data-key="' + tr + m + '"><span class="wfc">' + (sm === "done" ? ic("check", "ic s") : sm === "skip" ? "–" : m + 1) + '</span><span class="wft">' + esc(TRACKS[tr].steps[m].t) + "</span></button>"; }
    return '<div class="stepper" role="group" aria-label="Steps">' + nodes + '</div><p class="stepsum">' + done + " of " + tot + " steps done" + (cur1 >= 0 && done < tot ? " · Next: step " + (cur1 + 1) : done === tot && tot ? " · All done" : "") + "</p>";
  }
  var PROC = [["access", "Access recovery"], ["verify", "Verification"], ["whatsapp", "WhatsApp API"], ["wname", "WhatsApp name verification"], ["hader", "Hader onboarding prerequisites"], ["health", "Health check"]], editProcs = false;
  function procs() { return (cur && cur.client.procedures) || []; }
  function has(tr) { return procs().indexOf(tr) >= 0; }
  var PDESC = { access: "Get the client back into a Page they can’t control.", verify: "Verify the business with Meta.", whatsapp: "Connect a WhatsApp number to the WhatsApp Business API, with a display name check.", wname: "Check the WhatsApp display name and get it approved by Meta.", hader: "For the WhatsApp coexistence option: full access to the business portfolio, and the exact same business name on WhatsApp.", health: "Check that the client’s accounts are safe." };
  function procSelector(pre, sel) {
    sel = sel || [];
    return '<div class="procsel" role="group" aria-label="Procedures">' + PROC.map(function (o) { return '<label class="popt"><input type="checkbox" name="' + pre + '_p" value="' + o[0] + '"' + (sel.indexOf(o[0]) >= 0 ? " checked" : "") + '><span><b>' + o[1] + "</b><small>" + PDESC[o[0]] + "</small></span></label>"; }).join("") + '</div><p class="muted small">Tick everything this client needs. Most clients need just one.</p>';
  }
  function readProcs(pre) { return Array.prototype.map.call(document.querySelectorAll('input[name="' + pre + '_p"]:checked'), function (i) { return i.value; }); }
  function assignPanel() {
    var c = cur.client; return '<div class="panel procbar"><span class="lbl">Assigned to</span> <select id="assign" class="pfilter" aria-label="Assigned to">' + teamOptions(c.assigned_to, c) + "</select>" + (me && c.assigned_to !== me.id ? ' <button class="btn plain sm" data-act="assignme">Assign to me</button>' : "") + (c.assigned_to && !c.assigned_active ? ' <span class="chip warn">This person is inactive. Please reassign.</span>' : "") + "</div>";
  }
  function setAssignee(v) {
    api("PATCH", "/api/clients/" + cur.client.id, { assigned_to: v }).then(function (r) { cur.client = r.client; paintClient("overview", true); toast(r.client.assigned_to ? "Assigned to " + r.client.assigned_name : "Unassigned"); }).catch(function (x) { toast(x.message); paintClient("overview", true); });
  }
  function procPanel() {
    var p = procs();
    if (!p.length) return '<div class="panel next"><span class="lbl">First step</span><h2>What does this client need?</h2><p class="muted">Pick the procedure so the team only sees what applies. You can change it later.</p>' + procSelector("pc", []) + '<div class="toolbar"><button class="btn" data-act="saveprocs" data-pre="pc">Continue</button></div></div>';
    if (editProcs) return '<div class="panel"><h2>Procedure</h2>' + procSelector("pc", p) + '<div class="toolbar"><button class="btn sm" data-act="saveprocs" data-pre="pc">Save</button><button class="btn plain sm" data-act="editprocs">Cancel</button></div><p class="muted small">Switching a procedure off hides it. Anything already entered is kept.</p></div>';
    return '<div class="panel procbar"><span class="lbl">Procedure</span> ' + PROC.filter(function (x) { return has(x[0]); }).map(function (x) { return '<span class="chip info">' + x[1] + "</span>"; }).join(" ") + ' <button class="btn plain sm" data-act="editprocs">Change</button></div>';
  }
  function tabList() {
    var t2 = [["overview", "Overview"], ["profile", "Profile"]]; if (has("access")) t2.push(["access", "Access recovery"]); if (has("verify")) t2.push(["verify", "Verification"]); if (has("whatsapp")) t2.push(["whatsapp", "WhatsApp API"]); if (has("wname")) t2.push(["wname", "WhatsApp name"]); if (has("hader")) { t2.push(["hader", "Hader prerequisites"]); t2.push(["hader-whatsapp", "Hader WhatsApp"]); }
    if (has("verify") || has("whatsapp") || has("wname")) t2.push(["documents", "Documents"]); if (has("health")) t2.push(["health", "Health check"]); t2.push(["activity", "Activity"]); return t2;
  }
  function kvList(rows) { var r = rows.filter(function (x) { return x[1]; }); return r.length ? '<dl class="kvl">' + r.map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("") + "</dl>" : '<p class="muted">Nothing entered yet.</p>'; }
  function nextAction() {
    var cand = null;
    ["access", "verify", "whatsapp", "wname", "hader"].filter(has).forEach(function (tr) {
      if (cand) return; var started = TRACKS[tr].steps.some(function (_, i) { return sst(tr, i) !== "todo"; }); if (!started) return;
      var n = TRACKS[tr].steps.length, i, pick = -1; for (i = 0; i < n; i++) if (sst(tr, i) === "active") { pick = i; break; }
      if (pick < 0) for (i = 0; i < n; i++) if (sst(tr, i) === "todo") { pick = i; break; }
      if (pick >= 0) cand = { tr: tr, i: pick, active: sst(tr, pick) === "active" };
    });
    return cand;
  }
  var HEALTH = [
    ["Can at least two people in the company fully manage the Page?", "Add a second admin so one person leaving never locks the client out."], ["Does the company’s own business account own the Page, Instagram and ad account?", "If an agency or old employee owns them, the client could lose them."],
    ["Have people who left, and old agencies, been removed from the accounts?", "Remove anyone you don’t recognise or who no longer works with the client."], ["Is two-step login turned on for everyone who manages the accounts?", "This stops most account thefts."],
    ["Has Meta verified the business?", "Verification unlocks higher limits and WhatsApp business tools."], ["Is the contact email on the business account a company email?", "Not a personal Gmail or a former employee’s mailbox."]
  ];

  if (window.__REPORT) { window.PortalDefs = { HD: HD, ACCESS: ACCESS, VERIFY: VERIFY, WA: WA, DNS: DNS, QUAL: QUAL, TRACKS: TRACKS, HEALTH: HEALTH, PROC: PROC, WHO: WHO }; return; } // the PDF report reuses these definitions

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
  function openNewClient(holdingId) {
    var rd = new Date(); rd.setMonth(rd.getMonth() + 6);
    openModal("<h2>New client</h2><div id=\"me\"></div>" + mf("nc_name", "Business name", "text", "", "required") + '<div class="grid2">' + mf("nc_contact", "Contact person") + mf("nc_role", "Their role") + mf("nc_phone", "Phone") + mf("nc_wa", "WhatsApp number") + mf("nc_email", "Email", "email") + mf("nc_country", "Country") + '<div class="field"><label for="nc_hold">Holding (one contact, several businesses)</label><select id="nc_hold">' + holdingOptions(holdingId, true) + '</select></div><div class="field"><label for="nc_assign">Assigned to</label><select id="nc_assign">' + teamOptions(me.id) + "</select></div>" + mf("nc_review", "Next review date", "date", rd.toISOString().slice(0, 10)) + '</div><div class="lbl">What does this business need?</div>' + procSelector("nc", []) + '<div class="foot"><button class="btn plain" data-act="closemodal">Cancel</button><button class="btn" data-act="createclient">Create client</button></div>');
  }
  var team = [], holdings = [], collapsed = {};
  function loadHoldings() { return api("GET", "/api/holdings").then(function (r) { holdings = r.holdings; }).catch(function () {}); }
  function holdingOptions(sel, withNone) { return (withNone ? '<option value="">No holding</option>' : "") + holdings.map(function (h) { return '<option value="' + h.id + '"' + (String(sel) === String(h.id) ? " selected" : "") + ">" + esc(h.name) + "</option>"; }).join(""); }
  function loadTeam() { return api("GET", "/api/team").then(function (r) { team = r.users; }).catch(function () {}); }
  function teamOptions(sel, c) {
    var o = '<option value="">Unassigned</option>' + team.map(function (u) { return '<option value="' + u.id + '"' + (String(sel) === String(u.id) ? " selected" : "") + ">" + esc(u.name) + (me && u.id === me.id ? " (me)" : "") + "</option>"; }).join("");
    if (c && c.assigned_to && !team.some(function (u) { return u.id === c.assigned_to; })) o += '<option value="' + c.assigned_to + '" selected>' + esc(c.assigned_name) + " (inactive)</option>";
    return o;
  }
  var PROC_WORDS = { hader: "hader", "hader onboarding": "hader", onboarding: "hader", prerequisites: "hader", coexistence: "hader", access: "access", "access recovery": "access", recovery: "access", verify: "verify", verification: "verify", verified: "verify", whatsapp: "whatsapp", "whatsapp api": "whatsapp", api: "whatsapp", name: "wname", "whatsapp name": "wname", "display name": "wname", "name verification": "wname", health: "health", "health check": "health" };
  function parseImport(text, dflt) {
    var seen = {}; listState.rows.forEach(function (c) { seen[c.name.trim().toLowerCase()] = "exists"; });
    return text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (line) {
      var f = line.split(/\s*\|\s*|\t/), name = (f[0] || "").trim(), contact = (f[1] || "").trim(), pr = (f[2] || "").trim(), notes = (f[3] || "").trim(), wa = (f[4] || "").trim(), procs = [], problem = "";
      if (!pr) procs = [dflt]; else pr.split(/[,+;/]| and /i).forEach(function (w) { w = w.trim().toLowerCase(); if (!w) return; var k = PROC_WORDS[w]; if (!k) problem = "Unknown procedure “" + w + "”"; else if (procs.indexOf(k) < 0) procs.push(k); });
      var status = !name ? "Missing name" : problem ? problem : seen[name.toLowerCase()] ? "Already exists, will be skipped" : "New";
      if (name) seen[name.toLowerCase()] = seen[name.toLowerCase()] || "pasted";
      return { name: name, contact: contact, procs: procs, notes: notes, wa: wa, status: status, ok: status === "New" };
    });
  }
  function importPreview() {
    var el = document.getElementById("imp_prev"), btn = document.getElementById("imp_go"); if (!el) return;
    var rows = parseImport(document.getElementById("imp_text").value, document.getElementById("imp_proc").value), ok = rows.filter(function (r) { return r.ok; }).length;
    el.innerHTML = rows.length ? '<div class="tablewrap"><table class="mini"><thead><tr><th>Client</th><th>Contact</th><th>WhatsApp</th><th>Procedure</th><th>Result</th></tr></thead><tbody>' + rows.map(function (r) { return "<tr><td>" + esc(r.name) + "</td><td>" + esc(r.contact || (document.getElementById("imp_cn") || {}).value || "") + "</td><td>" + esc(r.wa) + "</td><td>" + r.procs.map(function (x) { return PN[x]; }).join(" + ") + '</td><td><span class="chip ' + (r.ok ? "ok" : "warn") + '">' + esc(r.status) + "</span></td></tr>"; }).join("") + "</tbody></table></div>" : '<p class="muted small">Nothing to import yet.</p>';
    btn.disabled = !ok; btn.textContent = ok ? "Import " + ok + " client" + (ok > 1 ? "s" : "") : "Import";
  }
  function bulkBar() {
    var n = Object.keys(selected).length; if (!n) return "";
    return '<div class="bulkbar" id="bulk"><b>' + n + " client" + (n > 1 ? "s" : "") + ' selected</b><select id="bulk_to" aria-label="Assign the selected clients to"><option value=""' + (listState.bulkTo ? "" : " selected") + ' disabled>Assign to…</option><option value="none"' + (listState.bulkTo === "none" ? " selected" : "") + ">Unassigned</option>" + team.map(function (u) { return '<option value="' + u.id + '"' + (listState.bulkTo === String(u.id) ? " selected" : "") + ">" + esc(u.name) + (me && u.id === me.id ? " (me)" : "") + "</option>"; }).join("") + '</select><button class="btn sm" data-act="bulkapply">Reassign</button><span class="bsep"></span><select id="bulk_h" aria-label="Group the selected businesses under a holding"><option value=""' + (listState.bulkH ? "" : " selected") + ' disabled>Group under…</option>' + holdings.map(function (h) { return '<option value="' + h.id + '"' + (listState.bulkH === String(h.id) ? " selected" : "") + ">" + esc(h.name) + "</option>"; }).join("") + '<option value="none">Remove from holding</option><option value="new">New holding…</option></select><button class="btn sm" data-act="bulkgroup">Group</button><button class="btn plain sm" data-act="bulkclear">Clear selection</button>' + (me && me.role === "admin" ? '<button class="btn danger sm" data-act="bulkdelete">Delete…</button>' : "") + "</div>";
  }
  function syncSelAll() {
    var all = document.getElementById("selall"); if (!all) return; var n = listState.shownIds.filter(function (id) { return selected[id]; }).length;
    all.checked = n > 0 && n === listState.shownIds.length; all.indeterminate = n > 0 && n < listState.shownIds.length;
  }
  function assignedCell(c) { return c.assigned_to ? esc(c.assigned_name) + (c.assigned_active ? "" : ' <span class="chip warn">Inactive</span>') : '<span class="chip warn">Unassigned</span>'; }
  var listState = { quick: "", q: "", proc: "", who: "", archived: false, rows: [], shownIds: [], bulkTo: "", bulkH: "" }, selected = {};
  var curHoldingId = null, holdT = null, holdDirty = false;
  function viewHolding(id) {
    curHoldingId = id; cur = null;
    root.innerHTML = shell("clients", '<p class="muted">Loading…</p>');
    Promise.all([api("GET", "/api/holdings/" + id), api("GET", "/api/clients"), loadTeam()]).then(function (res) {
      var h = res[0].holding, biz = res[0].businesses, loose = res[1].clients.filter(function (c) { return !c.holding_id; });
      root.innerHTML = shell("clients", '<a class="back" href="#/clients">' + ic("left") + 'All clients</a><div class="head"><div><p class="eyebrow">Holding</p><h1 id="hname">' + esc(h.name) + '</h1></div><div class="actions"><button class="btn" data-act="holdaddbiz" data-id="' + h.id + '">' + ic("plus") + 'Add business</button></div></div><div class="cp">' +
        '<div class="head head-s"><span class="muted small">Changes save automatically.</span><span class="saved" id="saved" role="status"></span></div>' +
        '<div class="panel"><h2>Holding details</h2><p class="muted">The contact details apply to every business in this holding, unless a business has its own.</p><div class="grid2">' +
        [["name", "Holding name"], ["contact_name", "Contact person"], ["contact_role", "Their role"], ["phone", "Phone"], ["email", "Email"]].map(function (f) { return '<div class="field"><label for="h_' + f[0] + '">' + f[1] + '</label><input id="h_' + f[0] + '" type="' + (f[0] === "email" ? "email" : "text") + '" data-hf="' + f[0] + '" value="' + esc(h[f[0]] || "") + '"></div>'; }).join("") + '</div><div class="field"><label for="h_notes">Notes</label><textarea id="h_notes" data-hf="notes">' + esc(h.notes || "") + "</textarea></div></div>" +
        "<div class=\"panel\"><h2>Businesses (" + biz.length + ")</h2>" + (biz.length ? '<div class="tablewrap"><table class="mini"><thead><tr><th>Business</th><th>WhatsApp</th><th>Procedure</th><th>Status</th><th>Assigned to</th><th></th></tr></thead><tbody>' + biz.map(function (c) { return '<tr class="click" data-go="#/clients/' + c.id + '/overview" tabindex="0"><td class="nm">' + esc(c.name) + '</td><td class="num">' + esc(c.whatsapp_number || "") + "</td><td>" + procNames(c) + "</td><td>" + statusChips(c) + "</td><td>" + assignedCell(c) + '</td><td><button class="btn plain sm" data-act="holdremove" data-id="' + c.id + '">Remove</button></td></tr>'; }).join("") + "</tbody></table></div>" : '<p class="muted">No businesses yet. Add a new one, or add an existing one below.</p>') + "</div>" +
        '<div class="panel"><h2>Add an existing business</h2><div class="copyrow"><select id="hold_attach" class="pfilter" aria-label="Business to add"><option value="">Choose a business…</option>' + loose.map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + "</option>"; }).join("") + '</select><button class="btn ghost sm" data-act="holdattach">Add to this holding</button></div></div>' +
        (biz.length ? "" : '<div class="panel"><button class="btn danger" data-act="holddelete">Delete this holding</button></div>') + "</div>");
    }).catch(function (e) { root.innerHTML = shell("clients", '<a class="back" href="#/clients">' + ic("left") + 'All clients</a><div class="err">' + esc(e.message) + "</div>"); });
  }
  function flushHolding() {
    clearTimeout(holdT); if (!holdDirty || !curHoldingId) return Promise.resolve(); holdDirty = false;
    var body = {}, els = document.querySelectorAll("[data-hf]"); if (!els.length) return Promise.resolve(); els.forEach(function (i) { body[i.dataset.hf] = i.value; });
    return api("PATCH", "/api/holdings/" + curHoldingId, body).then(function (r) { setSaved("All changes saved"); var n = document.getElementById("hname"); if (n) n.textContent = r.holding.name; return loadHoldings(); }).catch(function (e) { holdDirty = true; setSaved("Couldn’t save: " + e.message, true); });
  }
  function viewClients() {
    root.innerHTML = shell("clients", '<div class="head"><div><p class="eyebrow">Clients</p><h1>Client access</h1></div><div class="actions"><button class="btn plain" data-act="newholding">New holding</button><button class="btn plain" data-act="importclients">Import clients</button><button class="btn" data-act="newclient">' + ic("plus") + 'New client</button></div></div><div id="cl"><p class="muted">Loading…</p></div>');
    Promise.all([loadTeam(), loadHoldings()]).then(loadList);
  }
  function loadList() {
    api("GET", "/api/clients?archived=" + (listState.archived ? 1 : 0)).then(function (r) { listState.rows = r.clients; paintList(); }).catch(function (e) { var c = document.getElementById("cl"); if (c) c.innerHTML = '<div class="err">' + esc(e.message) + "</div>"; });
  }
  var PN = { access: "Access recovery", verify: "Verification", whatsapp: "WhatsApp API", wname: "WhatsApp name", hader: "Hader prerequisites", health: "Health check" };
  function procNames(c) { return c.procedures ? c.procedures.filter(function (x) { return x !== "health"; }).map(function (x) { return PN[x]; }).join(" + ") || "Health check" : '<span class="chip warn">Not chosen</span>'; }
  function statusChips(c) { if (!c.procedures) return '<span class="muted">—</span>'; var o = []; if (c.procedures.indexOf("access") >= 0) o.push(chip(ACCESS, c.access_status)); if (c.procedures.indexOf("verify") >= 0) o.push(chip(VERIFY, c.verify_status)); if (c.procedures.indexOf("whatsapp") >= 0) o.push(chip(WA, c.whatsapp_status)); if (c.procedures.indexOf("wname") >= 0) o.push(chip(DNS, c.wname_status)); if (c.procedures.indexOf("hader") >= 0) o.push(chip(HD, c.hader_status)); return o.length ? '<div class="chips">' + o.join("") + "</div>" : '<span class="muted">—</span>'; }
  var QUICK = [["", "All"], ["access", "Need access help"], ["verify", "Verification in progress"], ["verified", "Verified"], ["updates", "Client updates"], ["overdue", "Reviews overdue"]];
  function quickMatch(c, v, t) { return !v || (v === "access" && ["investigating", "requested", "claim"].indexOf(c.access_status) >= 0) || (v === "verify" && ["gathering", "domain", "submitted"].indexOf(c.verify_status) >= 0) || (v === "verified" && c.verify_status === "approved") || (v === "updates" && c.client_update) || (v === "overdue" && c.review_date && c.review_date < t); }
  function procLines(c) {
    var pr = c.procedures || [], o = [];
    if (!pr.length) return '<span class="chip warn">No procedure chosen</span>';
    if (pr.indexOf("access") >= 0) o.push(["Access recovery", chip(ACCESS, c.access_status)]);
    if (pr.indexOf("verify") >= 0) o.push(["Verification", chip(VERIFY, c.verify_status)]);
    if (pr.indexOf("whatsapp") >= 0) o.push(["WhatsApp API", chip(WA, c.whatsapp_status)]);
    if (pr.indexOf("wname") >= 0) o.push(["WhatsApp name", chip(DNS, c.wname_status)]);
    if (pr.indexOf("hader") >= 0) o.push(["Hader prerequisites", chip(HD, c.hader_status)]);
    if (pr.indexOf("health") >= 0) o.push(["Health check", c.health_answered ? (c.health_issues ? '<span class="chip bad">' + c.health_issues + " issue" + (c.health_issues > 1 ? "s" : "") + "</span>" : '<span class="chip ok">All good</span>') : '<span class="chip none">Not checked</span>']);
    return o.map(function (x) { return '<div class="pl"><span class="pln">' + x[0] + "</span>" + x[1] + "</div>"; }).join("");
  }
  function initials(n) { return (n || "?").split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join(""); }
  function rowHtml(c, grouped, t) {
    var hc = (holdings.filter(function (x) { return x.id === c.holding_id; })[0] || {}).contact_name || "";
    var who = c.contact_name_eff && !(grouped && c.contact_name_eff === hc) ? c.contact_name_eff : "";
    var sub = [who ? '<span>' + esc(who) + "</span>" : "", c.whatsapp_number ? '<span class="num">' + ic("phone", "ic s") + esc(c.whatsapp_number) + "</span>" : '<span class="muted">No WhatsApp number</span>'].filter(Boolean).join("");
    var rv = c.review_date ? (c.review_date < t ? '<span class="chip bad">Review overdue</span>' : '<span class="muted">Review ' + esc(fmtDate(c.review_date)) + "</span>") : "";
    var asg = c.assigned_to ? '<span class="av" aria-hidden="true">' + esc(initials(c.assigned_name)) + "</span><span>" + esc(c.assigned_name) + (c.assigned_active ? "" : ' <span class="chip warn">Inactive</span>') + "</span>" : '<span class="chip warn">Unassigned</span>';
    return '<div class="click cc' + (grouped ? " child" : "") + (selected[c.id] ? " on" : "") + '" data-go="#/clients/' + c.id + '/overview" tabindex="0"><span class="sel"><input type="checkbox" class="rowsel" data-id="' + c.id + '"' + (selected[c.id] ? " checked" : "") + ' aria-label="Select ' + esc(c.name) + '"></span><div class="ccmain"><div class="nm">' + esc(c.name) + (c.client_update ? ' <span class="chip warn">Client update</span>' : "") + '</div><div class="ccsub">' + sub + '</div></div><div class="ccproc">' + procLines(c) + '</div><div class="ccmeta"><div class="asg">' + asg + "</div>" + (rv ? "<div>" + rv + "</div>" : "") + "</div></div>";
  }
  function listBody(shown, t) {
    var by = {}, none = []; shown.forEach(function (c) { if (c.holding_id) (by[c.holding_id] = by[c.holding_id] || []).push(c); else none.push(c); });
    var ids = Object.keys(by).sort(function (x, y) { return (by[x][0].holding_name || "").toLowerCase() < (by[y][0].holding_name || "").toLowerCase() ? -1 : 1; }), out = "";
    ids.forEach(function (id) {
      var hh = holdings.filter(function (x) { return String(x.id) === id; })[0] || {}, rows = by[id], open = !collapsed[id], allSel = rows.every(function (c) { return selected[c.id]; });
      out += '<section class="hold"><div class="grp"><span class="sel"><input type="checkbox" class="grpsel" data-id="' + id + '"' + (allSel ? " checked" : "") + ' aria-label="Select every business in ' + esc(hh.name || "") + '"></span><button type="button" class="gtoggle" data-act="togglegroup" data-id="' + id + '" aria-expanded="' + open + '">' + ic(open ? "down" : "chev", "ic s") + '<b>' + esc(rows[0].holding_name) + '</b></button><span class="gmeta">' + (hh.contact_name && hh.contact_name !== rows[0].holding_name ? esc(hh.contact_name) + (hh.phone ? " · " + esc(hh.phone) : "") + " · " : "") + rows.length + " business" + (rows.length > 1 ? "es" : "") + '</span><a class="gopen" href="#/holdings/' + id + '">Open holding</a></div>';
      if (open) out += '<div class="hbody">' + rows.map(function (c) { return rowHtml(c, true, t); }).join("") + "</div>";
      out += "</section>";
    });
    if (none.length) { if (ids.length) out += '<h3 class="seclbl">Single businesses</h3>'; out += '<div class="cards">' + none.map(function (c) { return rowHtml(c, false, t); }).join("") + "</div>"; }
    return out;
  }
  function paintList() {
    var el = document.getElementById("cl"); if (!el) return;
    var rows = listState.rows, t = today(), q = listState.q.toLowerCase();
    var shown = rows.filter(function (c) { return (!listState.who || (listState.who === "me" ? me && c.assigned_to === me.id : listState.who === "none" ? !c.assigned_to : String(c.assigned_to) === listState.who)) && (!listState.proc || (c.procedures || []).indexOf(listState.proc) >= 0) && quickMatch(c, listState.quick, t) && (!q || (c.name + " " + c.contact_name_eff + " " + c.email_eff + " " + c.phone_eff + " " + (c.whatsapp_number || "") + " " + (c.holding_name || "")).toLowerCase().indexOf(q) >= 0); });
    var needs = rows.filter(function (c) { return ["investigating", "requested", "claim"].indexOf(c.access_status) >= 0; }).length;
    var prog = rows.filter(function (c) { return ["gathering", "domain", "submitted"].indexOf(c.verify_status) >= 0; }).length;
    var ver = rows.filter(function (c) { return c.verify_status === "approved"; }).length;
    var upd = rows.filter(function (c) { return c.client_update; }).length;
    var mine = rows.filter(function (c) { return me && c.assigned_to === me.id; }).length;
    var over = rows.filter(function (c) { return c.review_date && c.review_date < t; }).length;
    var html = "";
    listState.shownIds = shown.map(function (c) { return c.id; }); Object.keys(selected).forEach(function (k) { if (listState.shownIds.indexOf(Number(k)) < 0) delete selected[k]; });
    if (!listState.archived) html += '<div class="quick" role="group" aria-label="Quick filters">' + QUICK.map(function (x) { var n = x[0] ? rows.filter(function (c) { return quickMatch(c, x[0], t); }).length : rows.length; if (x[0] && !n && listState.quick !== x[0]) return ""; return '<button type="button" class="qf' + (listState.quick === x[0] ? " on" : "") + (x[0] && n ? " has-" + x[0] : "") + '" data-act="quick" data-v="' + x[0] + '">' + x[1] + " <b>" + n + "</b></button>"; }).join("") + "</div>";
    html += '<div class="toolbar"><div class="search">' + ic("search") + '<input type="search" id="sq" placeholder="Search clients" aria-label="Search clients" value="' + esc(listState.q) + '"></div><select id="af" class="pfilter" aria-label="Filter by assignee"><option value="">Everyone</option><option value="me"' + (listState.who === "me" ? " selected" : "") + '>Assigned to me</option><option value="none"' + (listState.who === "none" ? " selected" : "") + '>Unassigned</option>' + team.map(function (u) { return '<option value="' + u.id + '"' + (listState.who === String(u.id) ? " selected" : "") + ">" + esc(u.name) + "</option>"; }).join("") + '</select><select id="pf" class="pfilter" aria-label="Filter by procedure"><option value="">All procedures</option><option value="access"' + (listState.proc === "access" ? " selected" : "") + '>Access recovery</option><option value="verify"' + (listState.proc === "verify" ? " selected" : "") + '>Verification</option><option value="whatsapp"' + (listState.proc === "whatsapp" ? " selected" : "") + '>WhatsApp API</option><option value="wname"' + (listState.proc === "wname" ? " selected" : "") + '>WhatsApp name</option><option value="hader"' + (listState.proc === "hader" ? " selected" : "") + '>Hader prerequisites</option></select><button class="btn plain sm" data-act="togglearch">' + (listState.archived ? "Show active clients" : "Show archived") + "</button></div>";
    if (!rows.length) html += '<div class="panel empty"><h2>' + (listState.archived ? "No archived clients" : "No clients yet") + "</h2><p>" + (listState.archived ? "Archived clients appear here." : "Add your first client to start tracking their access and verification.") + "</p>" + (listState.archived ? "" : '<button class="btn" data-act="newclient">' + ic("plus") + "New client</button>") + "</div>";
    else if (!shown.length) html += '<div class="panel empty"><h2>No match</h2><p>Nothing matches “' + esc(listState.q) + "”.</p></div>";
    else html += bulkBar(shown) + '<label class="selallrow"><input type="checkbox" id="selall" aria-label="Select all shown businesses"> <span>Select all ' + shown.length + ' shown</span></label><div class="clist">' + listBody(shown, t) + "</div>";
    var focus = document.activeElement && document.activeElement.id === "sq", pos = focus ? document.activeElement.selectionStart : 0;
    el.innerHTML = html; syncSelAll(); if (focus) { var s = document.getElementById("sq"); s.focus(); s.setSelectionRange(pos, pos); }
  }

  /* ---------- client page ---------- */
  function viewClient(id, tab) {
    if (cur && String(cur.client.id) === String(id)) {
      return flushAll().then(function () { return api("GET", "/api/clients/" + id); }).then(function (r) { cur = r; paintClient(tab); }).catch(function () { paintClient(tab); });
    }
    root.innerHTML = shell("clients", '<p class="muted">Loading…</p>');
    api("GET", "/api/clients/" + id).then(function (r) { cur = r; paintClient(tab); }).catch(function (e) { root.innerHTML = shell("clients", '<a class="back" href="#/clients">' + ic("left") + 'All clients</a><div class="err">' + esc(e.message) + "</div>"); });
  }
  function headChips() { var o = []; if (has("access")) o.push(chip(ACCESS, (cur.data.access || {}).status || "none")); if (has("verify")) o.push(chip(VERIFY, (cur.data.verify || {}).status || "not_started")); if (has("whatsapp")) o.push(chip(WA, (cur.data.whatsapp || {}).status || "not_started")); if (has("wname")) o.push(chip(DNS, (cur.data.wname || {}).status || "none")); if (has("hader")) o.push(chip(HD, (cur.data.hader || {}).status || "not_started")); return o.length ? o.join(" ") : '<span class="chip warn">Procedure not chosen</span>'; }
  function captureRow() { if (!rowDirty || !cur) return; document.querySelectorAll("[data-o]").forEach(function (i) { cur.client[i.dataset.o] = i.value; }); }
  function paintClient(tab, keep) {
    captureRow();
    var c = cur.client, tl = tabList(); if (!tl.some(function (x) { return x[0] === tab; })) tab = "overview"; curTab = tab; var sy = window.scrollY;
    var inner = '<a class="back" href="#/clients">' + ic("left") + 'All clients</a><div class="head"><div><p class="eyebrow">' + esc([c.country, c.contact_name_eff, c.assigned_name && "Assigned to " + c.assigned_name].filter(Boolean).join(" · ") || "Client") + "</p><h1>" + esc(c.name) + (c.archived ? ' <span class="chip none">Archived</span>' : "") + '</h1>' + (c.holding_id ? '<p class="holdlink">Part of <a href="#/holdings/' + c.holding_id + '">' + esc(c.holding_name) + "</a></p>" : "") + '</div><div class="actions"><a class="btn plain sm" href="/report/' + c.id + '" target="_blank" rel="noopener">Export PDF</a><a class="btn plain sm" href="/report/' + c.id + '?view=summary" target="_blank" rel="noopener">One-page summary</a><span id="chips" class="chips">' + headChips() + "</span></div></div>" +
      '<div class="tabs" role="tablist">' + tl.map(function (t) { return '<a href="#/clients/' + c.id + "/" + t[0] + '"' + (t[0] === tab ? ' aria-current="page"' : "") + ">" + t[1] + "</a>"; }).join("") + "</div>" + '<div id="tab" class="cp">' + T[tab]() + "</div>";
    root.innerHTML = shell("clients", inner); document.querySelectorAll(".pbar i").forEach(function (i) { i.style.width = i.dataset.w + "%"; }); window.scrollTo(0, keep ? sy : 0);
  }
  function savedBar() { return '<div class="head head-s"><span class="muted small">Changes save automatically.</span><span class="saved" id="saved" role="status"></span></div>'; }
  function tx(s, k, label, extra) { var v = getPath(cur.data[s] || {}, k); return '<div class="field"><label for="f_' + s + k + '">' + label + '</label><input type="text" id="f_' + s + k + '" data-s="' + s + '" data-k="' + k + '" value="' + esc(v || "") + '"' + (extra || "") + "></div>"; }
  function ta(s, k, label) { var v = getPath(cur.data[s] || {}, k); return '<div class="field"><label for="f_' + s + k + '">' + label + '</label><textarea id="f_' + s + k + '" data-s="' + s + '" data-k="' + k + '">' + esc(v || "") + "</textarea></div>"; }
  function sel(s, k, label, list) { var v = getPath(cur.data[s] || {}, k) || list[0][0]; return '<div class="field"><label for="f_' + s + k + '">' + label + '</label><select id="f_' + s + k + '" data-s="' + s + '" data-k="' + k + '">' + opts(list, v) + "</select></div>"; }
  function cb(s, k, title, desc) { var on = !!getPath(cur.data[s] || {}, k), id = "c_" + s + k.replace(/\W/g, ""); return '<div class="rowline' + (on ? " done" : "") + '"><input type="checkbox" id="' + id + '" data-s="' + s + '" data-k="' + k + '" data-bool="1"' + (on ? " checked" : "") + '><div><label class="t" for="' + id + '">' + esc(title) + '</label><div class="d">' + esc(desc || "") + "</div></div></div>"; }
  function seg3(s, k, vals, labels, classes) { var v = getPath(cur.data[s] || {}, k) || ""; return '<div class="seg" role="radiogroup">' + vals.map(function (x, i) { var id = "g_" + s + k.replace(/\W/g, "") + x; return '<input type="radio" id="' + id + '" name="' + id.slice(0, -x.length) + '" data-s="' + s + '" data-k="' + k + '" value="' + x + '"' + (v === x ? " checked" : "") + '><label class="' + classes[i] + '" for="' + id + '">' + labels[i] + "</label>"; }).join("") + "</div>"; }

  function origin() { return location.origin; }
  function shareUrl(hash) { return origin() + "/c/" + cur.share.token + (hash ? "#" + hash : ""); }
  function updBanner() {
    var cl = cur.data.client || {}; if (!(cl.submitted && (!cl.acked || cl.acked < cl.submitted))) return "";
    var ticks = 0, s = cl.steps || {}; Object.keys(s).forEach(function (tr) { Object.keys(s[tr]).forEach(function (i) { if (s[tr][i]) ticks++; }); });
    var nf = (cur.files || []).filter(function (f) { return f.by_client; }).length;
    return '<div class="panel next upd"><span class="lbl">Client update</span><h2>' + esc(cur.client.contact_name_eff || "The client") + " sent an update " + ago(cl.submitted) + '</h2><p class="muted">' + ticks + " step" + (ticks === 1 ? "" : "s") + " ticked, " + nf + " file" + (nf === 1 ? "" : "s") + " uploaded. Check the steps and documents, then mark it as reviewed.</p><button class=\"btn\" data-act=\"ackclient\">Mark as reviewed</button></div>";
  }
  function sharePanel() {
    var s = cur.share, tr = s ? s.tracks : procs();
    var multi = procs().length > 1, boxes = !multi ? "" : PROC.filter(function (x) { return has(x[0]); }).map(function (x) { return '<label class="chk"><input type="checkbox" class="sh-track" value="' + x[0] + '"' + (tr.indexOf(x[0]) >= 0 ? " checked" : "") + "> " + x[1] + "</label>"; }).join("");
    var days = '<div class="field"><label for="sh_days">Link works for</label><select id="sh_days"><option value="7">7 days</option><option value="30" selected>30 days</option><option value="90">90 days</option><option value="0">No expiry</option></select></div>';
    if (!s) return '<div class="panel"><h2>Client link</h2><p class="muted">Create a private link for this client. They can open it on their own, or you can open it with them in a meeting and go through the steps together. Everything they tick, type or upload appears on this profile.</p>' + (multi ? '<div class="lbl">Sections to include</div><div class="chkrow">' + boxes + "</div>" : "") + days + '<button class="btn" data-act="sharecreate">Create client link</button></div>';
    return '<div class="panel"><h2>Client link</h2><p class="muted">Anyone with this link can see and fill in the sections below for this client only. Send it privately, for example on WhatsApp.</p><div class="copyrow"><code>' + esc(shareUrl()) + '</code><button class="btn sm" data-act="sharecopy">Copy link</button><a class="btn ghost sm" href="' + esc(shareUrl()) + '" target="_blank" rel="noopener">Open as client ' + ic("ext", "ic s") + "</a></div>" +
      '<p class="muted small linfo">' + (s.expires ? "Expires " + fmtDate(s.expires.slice(0, 10)) : "Never expires") + " · " + (s.seen ? "Last opened " + ago(s.seen) : "Not opened yet") + '</p>' + (multi ? '<div class="lbl">Sections included</div><div class="chkrow">' + boxes + '</div>' : "") + '<div class="toolbar">' + (multi ? '<button class="btn plain sm" data-act="sharesave">Save sections</button>' : "") + '<button class="btn plain sm" data-act="sharenew">Make a new link (stops the old one)</button><button class="btn danger sm" data-act="shareoff">Turn link off</button></div></div>';
  }
  function banner(icon, title, lead) { return '<div class="tone"><span class="tic">' + ic(icon, "ic xl") + "</span><div><h2>" + esc(title) + "</h2><p>" + esc(lead) + "</p></div></div>"; }
  var T = {
    overview: function () {
      var c = cur.client, d = cur.data, p = procs(), h = d.health && d.health.answers ? Object.keys(d.health.answers).filter(function (k) { return d.health.answers[k]; }).length : 0;
      var f = function (k, l, ty) { return '<div class="field"><label for="o_' + k + '">' + l + '</label><input id="o_' + k + '" type="' + (ty || "text") + '" data-o="' + k + '" value="' + esc(c[k] || "") + '"></div>'; };
      var na = nextAction(), nxt = na ? '<div class="panel next"><span class="lbl">Next action</span><h2>' + esc(TRACKS[na.tr].name) + ", step " + (na.i + 1) + ": " + esc(TRACKS[na.tr].steps[na.i].t) + '</h2><p class="muted">' + esc(TRACKS[na.tr].steps[na.i].why) + '</p><button class="btn" data-act="openstep" data-track="' + na.tr + '" data-i="' + na.i + '">' + (na.active ? "Continue this step" : "Start this step") + "</button></div>"
        : '<div class="panel next"><span class="lbl">Next action</span><h2>Nothing started yet</h2><p class="muted">Open the procedure and start the first step.</p><div class="toolbar">' + PROC.filter(function (x) { return has(x[0]); }).map(function (x, i) { return '<a class="btn' + (i ? " ghost" : "") + '" href="#/clients/' + c.id + "/" + x[0] + '">' + (x[0] === "health" ? "Run the health check" : "Start " + x[1].toLowerCase()) + "</a>"; }).join("") + "</div></div>";
      var summary = '<div class="summary">' + (has("access") ? '<div class="panel"><span class="lbl">Access recovery</span>' + chip(ACCESS, (d.access || {}).status || "none") + "</div>" : "") + (has("verify") ? '<div class="panel"><span class="lbl">Verification</span>' + chip(VERIFY, (d.verify || {}).status || "not_started") + "</div>" : "") +
        (has("whatsapp") ? '<div class="panel"><span class="lbl">WhatsApp API</span>' + chip(WA, (d.whatsapp || {}).status || "not_started") + ' ' + chip(DNS, (d.whatsapp || {}).dnstatus || "none") + "</div>" : "") + (has("wname") ? '<div class="panel"><span class="lbl">WhatsApp name</span>' + chip(DNS, (d.wname || {}).status || "none") + "</div>" : "") + (has("hader") ? '<div class="panel"><span class="lbl">Hader prerequisites</span>' + chip(HD, (d.hader || {}).status || "not_started") + "</div>" : "") + (has("health") ? '<div class="panel"><span class="lbl">Health check</span>' + (h ? (c.health_issues ? '<span class="chip bad">' + c.health_issues + " to fix</span>" : '<span class="chip ok">All good</span>') : '<span class="chip none">Not checked</span>') + "</div>" : "") + "</div>";
      var pr = d.profile || {}, miss = []; if (!c.contact_name_eff) miss.push("contact person"); if (!c.whatsapp_number) miss.push("WhatsApp number"); if (!c.phone_eff && !c.email_eff) miss.push("phone or email");
      var details = '<div class="panel"><h2>Profile</h2>' + kvList([["Business", c.name], ["Legal name", pr.legal], ["Holding", c.holding_name], ["Contact person", [c.contact_name_eff, c.contact_role_eff].filter(Boolean).join(", ")], ["WhatsApp number", c.whatsapp_number], ["Phone", c.phone_eff], ["Email", c.email_eff], ["Website", pr.website], ["Country", c.country], ["Next review", c.review_date ? fmtDate(c.review_date) : ""]]) + '<div class="field holdfield"><label for="holdsel">Holding</label><select id="holdsel">' + holdingOptions(c.holding_id, true) + "</select></div>" + (miss.length ? '<p class="muted">Missing: ' + esc(miss.join(", ")) + ".</p>" : "") + '<div class="toolbar"><a class="btn' + (miss.length ? "" : " ghost") + '" href="#/clients/' + c.id + '/profile">' + (miss.length ? "Add the missing details" : "Edit profile") + "</a></div></div>";
      var guide = '<div class="panel"><h2>Send the client the guide</h2><p class="muted">A plain-language walkthrough clients can follow themselves, with direct links into Meta.</p><div class="copyrow"><code>' + esc(location.origin + "/guide") + '</code><button class="btn ghost sm" data-act="copyguide">Copy link</button><a class="btn plain sm" href="/guide" target="_blank" rel="noopener">Open ' + ic("ext", "ic s") + "</a></div></div>";
      return updBanner() + assignPanel() + procPanel() + (p.length ? nxt + summary + sharePanel() : "") + details + (p.length ? guide : "");
    },
    access: function () {
      var a = cur.data.access || {}, tk = a.tickets || [];
      return banner("key", "Get back into the business Page", "Work through the steps in order. Most cases are solved at step 2 or 3 without contacting Meta.") + '<div class="warnbox">' + ic("warn") + '<p><b>Be careful.</b> Never pay anyone who promises to “recover” the Page for a fee, or who asks for a password or a code. Only Meta can give a Page back, and these offers are almost always scams.</p></div>' + savedBar() + '<div class="panel"><h2>Where things stand</h2><div class="grid2">' + sel("access", "status", "Status", ACCESS) + sel("access", "who", "Who set the Page up?", [["", "Not known"], ["former", "A former employee"], ["agency", "An agency or freelancer"], ["developer", "The website developer"], ["family", "A family member or friend"]]) + tx("access", "contact", "Their contact (if known)") + tx("access", "page", "Page link or ID") + "</div>" + ta("access", "notes", "Notes") + "</div>" +
        '<div class="panel"><h2>Guided steps</h2><p class="muted">Start a step to open it. Each one shows where to click in Meta and the message to send. Most cases are solved at steps 2 or 3 without contacting Meta.</p>' + progress("access") + '<div class="wf">' + TRACKS.access.steps.map(function (s, i) { return stepCard("access", i); }).join("") + "</div>" + "</div>" +
        '<div class="panel"><h2>Meta support ticket log</h2><div class="tablewrap"><table class="mini"><thead><tr><th>Date</th><th>Channel</th><th>Ticket / case #</th><th>Outcome / next step</th><th></th></tr></thead><tbody>' +
        tk.map(function (r, i) { var p = "tickets." + i + "."; return '<tr><td><input type="date" aria-label="Date" data-s="access" data-k="' + p + 'date" value="' + esc(r.date || "") + '"></td><td><input type="text" aria-label="Channel" data-s="access" data-k="' + p + 'channel" value="' + esc(r.channel || "") + '"></td><td><input type="text" aria-label="Case number" data-s="access" data-k="' + p + 'case" value="' + esc(r.case || "") + '"></td><td><input type="text" aria-label="Outcome" data-s="access" data-k="' + p + 'outcome" value="' + esc(r.outcome || "") + '"></td><td><button class="btn plain sm" data-act="delticket" data-i="' + i + '" aria-label="Remove row">' + ic("x", "ic s") + "</button></td></tr>"; }).join("") +
        '</tbody></table></div><p><button class="btn ghost sm" data-act="addticket">' + ic("plus", "ic s") + "Add ticket</button></p></div>";
    },
    verify: function () {
      return banner("badge", "Get the business verified", "Five steps. Verification proves to Meta that the business is real, and unlocks higher limits and the WhatsApp business tools.") + savedBar() + '<div class="panel"><h2>Verification status</h2><div class="grid2">' + sel("verify", "status", "Status", VERIFY) + tx("verify", "ref", "Meta case or reference") + '<div class="field"><label for="f_vsub">Submitted on</label><input type="date" id="f_vsub" data-s="verify" data-k="submitted" value="' + esc((cur.data.verify || {}).submitted || "") + '"></div>' + tx("verify", "txt", "Domain DNS TXT record") + "</div>" + ta("verify", "notes", "Notes, including any rejection reason") + "</div>" +
        '<div class="panel"><h2>Guided steps</h2><p class="muted">Start a step to open it and see what to do and which documents are needed.</p>' + progress("verify") + '<div class="wf">' + TRACKS.verify.steps.map(function (s, i) { return stepCard("verify", i); }).join("") + "</div>" + "</div>" +
        '<div class="panel"><h2>Business details (must match exactly everywhere)</h2><div class="grid2">' + tx("verify", "details.name", "Legal business name") + tx("verify", "details.addr", "Address") + tx("verify", "details.phone", "Phone") + tx("verify", "details.site", "Website") + tx("verify", "details.mail", "Work email") + "</div></div>";
    },
    wname: function () {
      var w = cur.data.wname || {}, vd = (cur.data.verify || {}).details || {};
      function fld(k, label, fb, ph) { return '<div class="field"><label for="f_n' + k + '">' + label + '</label><input type="text" id="f_n' + k + '" data-s="wname" data-k="' + k + '" value="' + esc(w[k] != null && w[k] !== "" ? w[k] : fb || "") + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + "></div>"; }
      var r = window.NameCheck.run(w.display || "", w.legal || vd.name || "", w.site || vd.site || "");
      return banner("chat", "Get the WhatsApp display name approved", "Check the name before it goes to Meta, then track Meta’s decision. A rejected name delays the whole WhatsApp setup.") + savedBar() +
        '<div class="panel"><h2>Display name</h2><div class="grid2">' + sel("wname", "status", "Display name status in Meta", DNS) + '<div class="field"><label for="f_nsub">Submitted on</label><input type="date" id="f_nsub" data-s="wname" data-k="submitted" value="' + esc(w.submitted || "") + '"></div></div>' + ta("wname", "notes", "Notes, including any rejection reason") + "</div>" +
        '<div class="panel"><h2>Display name check</h2><p class="muted">Type the name the client wants to show on WhatsApp. The check runs as you type.</p><div class="grid2">' + fld("display", "Display name") + fld("legal", "Legal business name", vd.name) + fld("site", "Website", vd.site, "https://") + fld("number", "WhatsApp phone number", cur.client.whatsapp_number, "+961 …") + '</div><div id="ncres">' + window.NameCheck.html(r) + "</div></div>" +
        '<div class="panel"><h2>Guided steps</h2><p class="muted">Start a step to open it and see what to do and which documents are needed.</p>' + progress("wname") + '<div class="wf">' + TRACKS.wname.steps.map(function (s, i) { return stepCard("wname", i); }).join("") + "</div>" + "</div>";
    },
    profile: function () {
      var c = cur.client, pr = cur.data.profile || {}, cs = pr.contacts || [];
      function hp(k) { var h = c.holding_id ? (cur.holding || {}) : null; var v = c.holding_id ? c[{ contact_name: "contact_name_eff", contact_role: "contact_role_eff", phone: "phone_eff", email: "email_eff" }[k]] : ""; return !c[k] && v ? "Same as the holding: " + v : ""; }
      function r(k, label, ty, ph) { return '<div class="field"><label for="p_' + k + '">' + label + '</label><input id="p_' + k + '" type="' + (ty || "text") + '" data-o="' + k + '" value="' + esc(c[k] || "") + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + "></div>"; }
      return '<div class="head head-s"><span class="muted small">Changes save automatically.</span><span class="saved" id="saved" role="status"></span></div>' +
        '<div class="panel"><h2>Business</h2><div class="grid2">' + r("name", "Business name") + tx("profile", "legal", "Legal name (as on the registration)") + tx("profile", "website", "Website") + r("country", "Country") + "</div>" + tx("profile", "address", "Address") + r("review_date", "Next review date", "date") + "</div>" +
        '<div class="panel"><h2>WhatsApp</h2><div class="grid2">' + r("whatsapp_number", "WhatsApp number", "text", "+961 …") + '</div><p class="muted small">The WhatsApp pages and the client’s own page start from this number.</p></div>' +
        '<div class="panel"><h2>Main contact</h2><div class="grid2">' + r("contact_name", "Contact person", "text", hp("contact_name")) + r("contact_role", "Their role", "text", hp("contact_role")) + r("phone", "Phone", "text", hp("phone")) + r("email", "Email", "email", hp("email")) + "</div></div>" +
        '<div class="panel"><h2>Other contacts</h2><p class="muted">For example someone in accounting or operations.</p>' + (cs.length ? '<div class="tablewrap"><table class="mini"><thead><tr><th>Name</th><th>Role</th><th>Phone</th><th>Email</th><th></th></tr></thead><tbody>' + cs.map(function (x, i) { var k = "contacts." + i + "."; return '<tr><td><input type="text" aria-label="Name" data-s="profile" data-k="' + k + 'name" value="' + esc(x.name || "") + '"></td><td><input type="text" aria-label="Role" data-s="profile" data-k="' + k + 'role" value="' + esc(x.role || "") + '"></td><td><input type="text" aria-label="Phone" data-s="profile" data-k="' + k + 'phone" value="' + esc(x.phone || "") + '"></td><td><input type="text" aria-label="Email" data-s="profile" data-k="' + k + 'email" value="' + esc(x.email || "") + '"></td><td><button class="btn plain sm" data-act="delcontact" data-i="' + i + '" aria-label="Remove contact">' + ic("x", "ic s") + "</button></td></tr>"; }).join("") + "</tbody></table></div>" : "") + '<p><button class="btn ghost sm" data-act="addcontact">' + ic("plus", "ic s") + "Add contact</button></p></div>" +
        '<div class="panel"><h2>Notes</h2><div class="field"><textarea id="p_notes" aria-label="Notes" data-o="notes">' + esc(c.notes || "") + '</textarea></div><div class="toolbar"><button class="btn danger" data-act="archive">' + (c.archived ? "Restore client" : "Archive client") + "</button></div></div>";
    },
    hader: function () {
      var h = cur.data.hader || {}, vd = (cur.data.verify || {}).details || {};
      function f2(k, label, fb, ph) { return '<div class="field"><label for="f_h' + k + '">' + label + '</label><input type="text" id="f_h' + k + '" data-s="hader" data-k="' + k + '" value="' + esc(h[k] != null && h[k] !== "" ? h[k] : fb || "") + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + "></div>"; }
      return banner("badge", "Hader onboarding prerequisites", "For the WhatsApp coexistence option. Two things must be true first: the user has full access to the business portfolio, and the exact same business name is used on WhatsApp. Then we create the Hader tenant and connect their WhatsApp by scanning a QR code.") + savedBar() +
        '<div class="panel"><h2>Where things stand</h2><div class="grid2">' + sel("hader", "status", "Status", HD) + tx("hader", "tenant", "Hader tenant (name or link)") + "</div>" + ta("hader", "notes", "Notes") + "</div>" +
        '<div class="panel"><h2>Business name check</h2><p class="muted">Copy each name exactly as it appears. The check is strict: any difference, even a capital letter or a space, counts as a mismatch.</p><div class="grid2">' + f2("portfolio", "Business name on the business portfolio", vd.name) + f2("wa", "Business name on WhatsApp") + '</div><div id="cmpres">' + window.NameCheck.compareHtml(window.NameCheck.compare(h.portfolio != null && h.portfolio !== "" ? h.portfolio : vd.name, h.wa)) + "</div></div>" +
        '<div class="panel"><h2>Guided steps</h2>' + progress("hader") + '<div class="wf">' + TRACKS.hader.steps.map(function (s, i) { return stepCard("hader", i); }).join("") + "</div>" + "</div>";
    },
    "hader-whatsapp": function () {
      var c = cur.client, h = cur.data.hader || {}, vd = (cur.data.verify || {}).details || {}, portfolio = h.portfolio != null && h.portfolio !== "" ? h.portfolio : vd.name;
      function r(k, label, ty, ph) { return '<div class="field"><label for="w_' + k + '">' + label + '</label><input id="w_' + k + '" type="' + (ty || "text") + '" data-o="' + k + '" value="' + esc(c[k] || "") + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + "></div>"; }
      var qr = sst("hader", 3);
      return banner("chat", "WhatsApp for Hader", "The client’s WhatsApp number and business name, and whether their WhatsApp is connected to Hader.") + savedBar() +
        '<div class="panel"><h2>WhatsApp details</h2><div class="grid2">' + r("whatsapp_number", "WhatsApp number", "text", "+961 …") +
        '<div class="field"><label for="f_hwa2">Business name on WhatsApp</label><input type="text" id="f_hwa2" data-s="hader" data-k="wa" value="' + esc(h.wa || "") + '"></div></div>' +
        '<p class="small muted">Business name on the business portfolio: <b>' + esc(portfolio || "not entered yet") + '</b>. Enter it on the Hader prerequisites tab or under Verification.</p><div id="cmpres">' + window.NameCheck.compareHtml(window.NameCheck.compare(portfolio, h.wa)) + "</div></div>" +
        '<div class="panel"><h2>Connection to Hader</h2><div class="grid2">' + sel("hader", "connection", "Status", HCON) + '<div class="field"><label for="f_hco">Connected on</label><input type="date" id="f_hco" data-s="hader" data-k="connectedOn" value="' + esc(h.connectedOn || "") + '"></div></div>' + tx("hader", "tenant", "Hader tenant (name or link)") + ta("hader", "wnotes", "Notes") +
        '<p class="muted small">Connecting means scanning the QR code on the client’s WhatsApp. Starting or finishing that step on the Hader prerequisites tab updates this status for you. QR step: <b>' + ({ todo: "not started", active: "in progress", done: "done", skip: "skipped" }[qr]) + '</b>. <a href="#/clients/' + c.id + '/hader">Open the Hader steps</a></p></div>';
    },
    whatsapp: function () {
      var w = cur.data.whatsapp || {}, vd = (cur.data.verify || {}).details || {};
      function fld(k, label, fb, ph) { return '<div class="field"><label for="f_w' + k + '">' + label + '</label><input type="text" id="f_w' + k + '" data-s="whatsapp" data-k="' + k + '" value="' + esc(w[k] != null && w[k] !== "" ? w[k] : fb || "") + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + "></div>"; }
      var r = window.NameCheck.run(w.display || "", w.legal || vd.name || "", w.site || vd.site || "");
      return banner("chat", "Set up the WhatsApp Business API", "Connect the client’s WhatsApp number to Meta’s WhatsApp Business Platform. Check the display name first: it is the most common reason a number gets stuck.") + savedBar() +
        '<div class="panel"><h2>Where things stand</h2><div class="grid2">' + sel("whatsapp", "status", "Status", WA) + sel("whatsapp", "dnstatus", "Display name status in Meta", DNS) + sel("whatsapp", "quality", "Quality rating", QUAL) + tx("whatsapp", "tier", "Messaging limit tier") + "</div>" + ta("whatsapp", "dnreason", "Display name notes, including any rejection reason") + "</div>" +
        '<div class="panel"><h2>Display name check</h2><p class="muted">Type the name the client wants to show on WhatsApp. The check runs as you type.</p><div class="grid2">' + fld("display", "Display name") + fld("legal", "Legal business name", vd.name) + fld("site", "Website", vd.site, "https://") + fld("number", "WhatsApp phone number", cur.client.whatsapp_number, "+961 …") + '</div><div id="ncres">' + window.NameCheck.html(r) + "</div></div>" +
        '<div class="warnbox">' + ic("warn") + '<p><b>No secrets here.</b> Never paste an access token, a password or card details into this portal. Note where the token is kept (for example the name of the password manager entry).</p></div>' +
        '<div class="panel"><h2>Configuration details</h2><div class="grid2">' + tx("whatsapp", "portfolioId", "Business portfolio ID") + tx("whatsapp", "wabaId", "WhatsApp Business account ID") + tx("whatsapp", "phoneId", "Phone number ID") + tx("whatsapp", "appId", "Meta app ID") + tx("whatsapp", "webhook", "Webhook callback URL") + tx("whatsapp", "tokenWhere", "Where the access token is stored (not the token)") + "</div></div>" +
        '<div class="panel"><h2>Guided steps</h2><p class="muted">Start a step to open it and see what to do and which documents are needed.</p>' + progress("whatsapp") + '<div class="wf">' + TRACKS.whatsapp.steps.map(function (s, i) { return stepCard("whatsapp", i); }).join("") + "</div>" + "</div>";
    },
    documents: function () {
      var total = 0, have = 0, html = "";
      ["verify", "whatsapp", "wname"].filter(has).forEach(function (tr) { TRACKS[tr].docs.forEach(function (d) { total++; if (dst(tr, d[0]) === "have") have++; }); });
      html += savedBar() + '<div class="summary"><div class="panel"><span class="lbl">Documents received</span><b class="big">' + have + " of " + total + '</b></div></div>';
      ["verify", "whatsapp", "wname"].filter(has).forEach(function (tr) {
        html += '<div class="panel"><h2>' + TRACKS[tr].name + "</h2>" + TRACKS[tr].docs.map(function (d) {
          var si = -1; TRACKS[tr].steps.forEach(function (s, i) { if (s.docs && s.docs.indexOf(d[0]) >= 0) si = i; });
          return docRow(tr, d[0]).replace('<div class="d">' + esc(d[2]) + "</div>", '<div class="d">' + esc(d[2]) + (si >= 0 ? " Needed for step " + (si + 1) + "." : "") + "</div>");
        }).join("") + "</div>";
      });
      return html;
    },
    health: function () {
      var a = (cur.data.health || {}).answers || {};
      return savedBar() + '<div class="panel"><h2>Health check</h2><p class="muted">Run this with the client on screen. Anything marked No becomes a to-do and shows on the client list.</p>' + HEALTH.map(function (q, i) {
        return '<div class="q"><div><b>' + esc(q[0]) + '</b><div class="why">' + esc(q[1]) + "</div></div>" + seg3("health", "answers." + i, ["y", "n", "u"], ["Yes", "No", "Not sure"], ["y", "n", "u"]) + '<textarea aria-label="Notes for question ' + (i + 1) + '" placeholder="Notes" data-s="health" data-k="notes.' + i + '">' + esc(getPath(cur.data.health || {}, "notes." + i) || "") + "</textarea></div>";
      }).join("") + "</div>" + (Object.keys(a).length ? '<p class="muted small">Next review date is set on the Overview tab.</p>' : "");
    },
    activity: function () {
      var feed = cur.activity.length ? cur.activity.map(function (a) {
        return '<div class="ev ' + a.kind + '"><div class="dot">' + ic(a.kind === "note" ? "note" : a.kind === "status" ? "flag" : "check", "ic s") + '</div><div><div class="txt">' + esc(a.text) + '</div><div class="meta">' + esc(a.user || (/^Client/.test(a.text) ? "Client" : "System")) + " · " + ago(a.at) + "</div></div></div>";
      }).join("") : '<p class="muted">Nothing yet.</p>';
      return '<div class="panel"><h2>Add a note</h2><div class="field"><label for="nt" class="lbl">What happened? (calls, messages sent, decisions)</label><textarea id="nt"></textarea></div><button class="btn" data-act="addnote">Add note</button></div><div class="panel"><h2>History</h2><div class="feed">' + feed + "</div></div>";
    }
  };

  /* ---------- autosave ---------- */
  function setSaved(txt, bad) { var s = document.getElementById("saved"); if (s) { s.textContent = txt; s.className = "saved" + (bad ? " err" : ""); } }
  function flush(sec) {
    clearTimeout(saveT[sec]); if (!dirty[sec] || !cur) return Promise.resolve(); delete dirty[sec];
    setSaved("Saving…");
    var logs = pendingLog[sec] || []; pendingLog[sec] = [];
    return api("PUT", "/api/clients/" + cur.client.id + "/data/" + sec, Object.assign({}, cur.data[sec] || {}, { _log: logs })).then(function () {
      setSaved("All changes saved"); var c = document.getElementById("chips"); if (c) c.innerHTML = headChips();
    }).catch(function (e) { dirty[sec] = true; setSaved("Couldn’t save: " + e.message, true); });
  }
  function touch(sec) { dirty[sec] = true; setSaved("Saving…"); clearTimeout(saveT[sec]); saveT[sec] = setTimeout(function () { flush(sec); }, 700); }
  var rowT = null, rowDirty = false;
  function touchRow() { rowDirty = true; setSaved("Saving…"); clearTimeout(rowT); rowT = setTimeout(flushRow, 700); }
  function flushRow() {
    clearTimeout(rowT); if (!rowDirty || !cur) return Promise.resolve(); rowDirty = false;
    var body = {}, els = document.querySelectorAll("[data-o]"); if (!els.length) return Promise.resolve();
    els.forEach(function (i) { body[i.dataset.o] = i.value; });
    return api("PATCH", "/api/clients/" + cur.client.id, body).then(function (r) { cur.client = r.client; setSaved("All changes saved"); }).catch(function (e) { rowDirty = true; setSaved("Couldn’t save: " + e.message, true); });
  }
  function flushAll() { return Promise.all(Object.keys(dirty).map(flush).concat(rowDirty ? [flushRow()] : []).concat(holdDirty ? [flushHolding()] : [])); }
  document.addEventListener("visibilitychange", function () { if (document.hidden) flushAll(); });
  window.addEventListener("beforeunload", function (e) { if (Object.keys(dirty).length || rowDirty || holdDirty) { flushAll(); e.preventDefault(); } });

  /* ---------- team + account ---------- */
  var teamCounts = {};
  function viewTeam() {
    if (me.role !== "admin") { location.hash = "#/clients"; return; }
    root.innerHTML = shell("team", '<div class="head"><div><p class="eyebrow">Team</p><h1>Who can sign in</h1></div><div class="actions"><button class="btn" data-act="newuser">' + ic("plus") + 'Add team member</button></div></div><div id="tm"><p class="muted">Loading…</p></div>');
    Promise.all([api("GET", "/api/users"), api("GET", "/api/clients")]).then(function (res) {
      var r = res[0], counts = {}; res[1].clients.forEach(function (c) { if (c.assigned_to) counts[c.assigned_to] = (counts[c.assigned_to] || 0) + 1; });
      window.__users = r.users;
      $id("tm").innerHTML = '<div class="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Clients</th><th>Last sign-in</th><th></th></tr></thead><tbody>' + r.users.map(function (u) {
        return "<tr><td class=\"nm\">" + esc(u.name) + (u.id === me.id ? ' <span class="muted small">(you)</span>' : "") + "</td><td>" + esc(u.email) + "</td><td>" + (u.role === "admin" ? "Admin" : "Team member") + "</td><td>" + (u.active ? '<span class="chip ok">Active</span>' : '<span class="chip none">Deactivated</span>') + '</td><td>' + (counts[u.id] || 0) + '</td><td class="muted">' + ago(u.last_login) + '</td><td><button class="btn plain sm" data-act="edituser" data-id="' + u.id + '">Edit</button></td></tr>';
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
    if (t.id === "imp_text" || t.id === "imp_proc" || t.id === "imp_cn") { importPreview(); return; }
    if (t.id === "af") { listState.who = t.value; paintList(); return; }
    if (t.id === "pf") { listState.proc = t.value; paintList(); return; }
    if (t.dataset && t.dataset.hf) { holdDirty = true; setSaved("Saving…"); clearTimeout(holdT); holdT = setTimeout(flushHolding, 700); return; }
    if (t.dataset && t.dataset.o && cur) { touchRow(); return; }
    if (t.dataset && t.dataset.s && t.type !== "checkbox" && t.type !== "radio") { var d = cur.data; d[t.dataset.s] = d[t.dataset.s] || {}; setPath(d[t.dataset.s], t.dataset.k, t.value); touch(t.dataset.s); if ((t.dataset.s === "whatsapp" || t.dataset.s === "wname") && /^(display|legal|site)$/.test(t.dataset.k)) ncUpdate(t.dataset.s); if (t.dataset.s === "hader" && /^(portfolio|wa)$/.test(t.dataset.k)) cmpUpdate(); }
  });
  document.addEventListener("change", function (e) {
    var t = e.target;
    if (t.id === "bulk_to") { listState.bulkTo = t.value; return; }
    if (t.id === "bulk_h") { listState.bulkH = t.value; return; }
    if (t.id === "holdsel") { api("PATCH", "/api/clients/" + cur.client.id, { holding_id: t.value ? Number(t.value) : null }).then(function () { return api("GET", "/api/clients/" + cur.client.id); }).then(function (r) { cur = r; paintClient("overview", true); toast(r.client.holding_id ? "Added to " + r.client.holding_name : "Removed from the holding"); }).catch(function (x) { toast(x.message); }); return; }
    if (t.classList && t.classList.contains("grpsel")) { listState.rows.filter(function (c) { return String(c.holding_id) === t.dataset.id && listState.shownIds.indexOf(c.id) >= 0; }).forEach(function (c) { if (t.checked) selected[c.id] = true; else delete selected[c.id]; }); paintList(); return; }
    if (t.id === "selall") { listState.shownIds.forEach(function (id) { if (t.checked) selected[id] = true; else delete selected[id]; }); paintList(); return; }
    if (t.classList && t.classList.contains("rowsel")) { if (t.checked) selected[t.dataset.id] = true; else delete selected[t.dataset.id]; paintList(); return; }
    if (t.id === "assign") { setAssignee(t.value ? Number(t.value) : null); return; }
    if (!t.dataset || !t.dataset.s) return;
    var d = cur.data; d[t.dataset.s] = d[t.dataset.s] || {};
    if (t.type === "checkbox") { setPath(d[t.dataset.s], t.dataset.k, t.checked); var r = t.closest(".rowline"); if (r) r.classList.toggle("done", t.checked); }
    else if (t.type === "radio" && !t.checked) return; else setPath(d[t.dataset.s], t.dataset.k, t.value);
    var dr = t.closest(".docrow"); if (dr && t.type === "radio") dr.classList.toggle("have", t.value === "have");
    touch(t.dataset.s);
  });
  document.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".click")) { e.preventDefault(); location.hash = e.target.dataset.go; } });
  document.addEventListener("click", function (e) {
    var row = e.target.closest(".click"); if (row && !e.target.closest("a,button,input,label,.sel,select")) { location.hash = row.dataset.go; return; }
    var b = e.target.closest("[data-act]"); if (!b) return; var act = b.dataset.act;
    var fail = function (x) { toast(x.message); };
    if (act === "logout") { flushAll().then(function () { return api("POST", "/api/logout"); }).catch(function () {}).then(function () { me = null; cur = null; showLogin(); }); }
    else if (act === "togglearch") { listState.archived = !listState.archived; loadList(); }
    else if (act === "newclient") { openNewClient(null); }
    else if (act === "createclient") {
      api("POST", "/api/clients", { name: $id("nc_name").value, contact_name: $id("nc_contact").value, contact_role: $id("nc_role").value, phone: $id("nc_phone").value, whatsapp_number: $id("nc_wa").value, email: $id("nc_email").value, country: $id("nc_country").value, review_date: $id("nc_review").value, procedures: readProcs("nc"), assigned_to: $id("nc_assign").value ? Number($id("nc_assign").value) : null, holding_id: $id("nc_hold").value ? Number($id("nc_hold").value) : null })
        .then(function (r) { closeModal(); cur = null; location.hash = "#/clients/" + r.client.id + "/profile"; }).catch(function (x) { $id("me").innerHTML = '<div class="err">' + esc(x.message) + "</div>"; });
    }
    else if (act === "closemodal") closeModal();
    else if (act === "importclients") {
      openModal('<h2>Import clients</h2><p class="muted">Paste one client per line, or copy rows from a spreadsheet. Use this order: <b>Business name | Contact | Procedure | Notes | WhatsApp number</b>. Everything after the name is optional. Procedures: access, verification, whatsapp, name, hader, health (separate several with commas).</p><div class="field"><label for="imp_text">Clients</label><textarea id="imp_text" rows="7" placeholder="Wooden Bakery | Jana | access | Facebook access recovery"></textarea></div><div class="grid2"><div class="field"><label for="imp_proc">Procedure when a line has none</label><select id="imp_proc">' + PROC.map(function (x, i) { return '<option value="' + x[0] + '"' + (x[0] === "verify" ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + '</select></div><div class="field"><label for="imp_assign">Assigned to</label><select id="imp_assign">' + teamOptions(me.id) + '</select></div></div><div class="field"><label for="imp_hold">Holding (optional)</label><input type="text" id="imp_hold" list="imp_hlist" placeholder="e.g. Burj on Bay"><datalist id="imp_hlist">' + holdings.map(function (h) { return '<option value="' + esc(h.name) + '">'; }).join("") + '</datalist></div><p class="muted small">With a holding, the contact below is saved once on the holding and every business shares it. Without one, it is copied onto each client.</p><h3 class="sub2">Same contact for every client (optional)</h3><div class="grid2"><div class="field"><label for="imp_cn">Contact person</label><input type="text" id="imp_cn"></div><div class="field"><label for="imp_cr">Their role</label><input type="text" id="imp_cr"></div><div class="field"><label for="imp_ph">Phone</label><input type="text" id="imp_ph"></div><div class="field"><label for="imp_em">Email</label><input type="email" id="imp_em"></div><div class="field"><label for="imp_co">Country</label><input type="text" id="imp_co"></div></div><div id="imp_prev"><p class="muted small">Nothing to import yet.</p></div><div class="foot"><button class="btn plain" data-act="closemodal">Cancel</button><button class="btn" id="imp_go" data-act="importgo" disabled>Import</button></div>');
    }
    else if (act === "importgo") {
      var rows3 = parseImport($id("imp_text").value, $id("imp_proc").value).filter(function (r) { return r.ok; }), owner = $id("imp_assign").value ? Number($id("imp_assign").value) : null, rd = new Date(); rd.setMonth(rd.getMonth() + 6);
      b.disabled = true; var made = 0, chain = Promise.resolve(), hname = $id("imp_hold").value.trim(), hid = null;
      if (hname) chain = chain.then(function () {
        var ex = holdings.filter(function (h) { return h.name.toLowerCase() === hname.toLowerCase(); })[0];
        if (ex) { hid = ex.id; return; }
        return api("POST", "/api/holdings", { name: hname, contact_name: $id("imp_cn").value, contact_role: $id("imp_cr").value, phone: $id("imp_ph").value, email: $id("imp_em").value }).then(function (r) { hid = r.holding.id; });
      });
      rows3.forEach(function (r) { chain = chain.then(function () { return api("POST", "/api/clients", { name: r.name, holding_id: hid, contact_name: r.contact || (hname ? "" : $id("imp_cn").value), contact_role: hname ? "" : $id("imp_cr").value, phone: hname ? "" : $id("imp_ph").value, email: hname ? "" : $id("imp_em").value, country: $id("imp_co").value, notes: r.notes, whatsapp_number: r.wa, procedures: r.procs, assigned_to: owner, review_date: rd.toISOString().slice(0, 10) }).then(function () { made++; }); }); });
      chain.then(function () { closeModal(); toast(made + " client" + (made === 1 ? "" : "s") + " imported"); return loadHoldings().then(loadList); }).catch(function (x) { toast(x.message + (made ? " (" + made + " imported before the problem)" : "")); b.disabled = false; loadList(); });
    }
    else if (act === "bulkdelete") {
      var dl = listState.rows.filter(function (c) { return selected[c.id]; }); if (!dl.length) return;
      openModal('<h2>Delete ' + dl.length + ' client' + (dl.length > 1 ? "s" : "") + '?</h2><p>This permanently deletes the client' + (dl.length > 1 ? "s" : "") + ' below with their steps, notes, history and uploaded files. It can’t be undone.</p><ul class="dellist">' + dl.map(function (c) { return "<li>" + esc(c.name) + "</li>"; }).join("") + '</ul><p class="muted small">To just hide a client, use Archive on its Profile tab instead.</p><div class="foot"><button class="btn plain" data-act="closemodal">Cancel</button><button class="btn danger" data-act="bulkdeletego">Delete permanently</button></div>');
    }
    else if (act === "bulkdeletego") {
      b.disabled = true; api("POST", "/api/clients/bulk-delete", { ids: Object.keys(selected).map(Number) }).then(function (x) { closeModal(); selected = {}; toast(x.deleted + " client" + (x.deleted === 1 ? "" : "s") + " deleted"); return loadHoldings().then(loadList); }).catch(function (x) { b.disabled = false; toast(x.message); });
    }
    else if (act === "quick") { listState.quick = b.dataset.v; paintList(); }
    else if (act === "togglegroup") { collapsed[b.dataset.id] = !collapsed[b.dataset.id]; paintList(); }
    else if (act === "newholding" || (act === "bulkgroup" && listState.bulkH === "new")) {
      var bulk = act === "bulkgroup", src = bulk ? (listState.rows.filter(function (c) { return selected[c.id]; })[0] || {}) : {};
      if (bulk && !Object.keys(selected).length) return;
      openModal('<h2>New holding</h2><p class="muted">A holding is one contact or company that owns several businesses. Each business stays its own client.</p><div id="me"></div>' + mf("hd_name", "Holding name", "text", "", "required") + '<div class="grid2">' + mf("hd_cn", "Contact person", "text", src.contact_name_eff || "") + mf("hd_cr", "Their role", "text", src.contact_role_eff || "") + mf("hd_ph", "Phone", "text", src.phone_eff || "") + mf("hd_em", "Email", "email", src.email_eff || "") + '</div><div class="foot"><button class="btn plain" data-act="closemodal">Cancel</button><button class="btn" data-act="createholding" data-bulk="' + (bulk ? 1 : 0) + '">Create holding</button></div>');
    }
    else if (act === "createholding") {
      api("POST", "/api/holdings", { name: $id("hd_name").value, contact_name: $id("hd_cn").value, contact_role: $id("hd_cr").value, phone: $id("hd_ph").value, email: $id("hd_em").value }).then(function (r) {
        if (b.dataset.bulk === "1") return api("POST", "/api/clients/bulk-holding", { ids: Object.keys(selected).map(Number), holding_id: r.holding.id }).then(function (x) { closeModal(); selected = {}; listState.bulkH = ""; toast(x.changed + " business" + (x.changed === 1 ? "" : "es") + " grouped under " + r.holding.name); return loadHoldings().then(loadList); });
        closeModal(); location.hash = "#/holdings/" + r.holding.id;
      }).catch(function (x) { $id("me").innerHTML = '<div class="err">' + esc(x.message) + "</div>"; });
    }
    else if (act === "bulkgroup") {
      var gi = Object.keys(selected).map(Number); if (!gi.length) return; if (!listState.bulkH) { toast("Choose a holding."); return; }
      api("POST", "/api/clients/bulk-holding", { ids: gi, holding_id: listState.bulkH === "none" ? null : Number(listState.bulkH) }).then(function (x) { selected = {}; listState.bulkH = ""; toast(x.changed + " business" + (x.changed === 1 ? "" : "es") + (x.changed ? " updated" : ", nothing to change")); return loadHoldings().then(loadList); }).catch(function (x) { toast(x.message); });
    }
    else if (act === "holdaddbiz") { openNewClient(Number(b.dataset.id)); }
    else if (act === "holdremove") { api("PATCH", "/api/clients/" + b.dataset.id, { holding_id: null }).then(function () { toast("Removed from the holding"); return loadHoldings().then(function () { viewHolding(curHoldingId); }); }).catch(function (x) { toast(x.message); }); }
    else if (act === "holdattach") { var sv = $id("hold_attach").value; if (!sv) { toast("Choose a business to add."); return; } api("PATCH", "/api/clients/" + sv, { holding_id: curHoldingId }).then(function () { toast("Added to the holding"); return loadHoldings().then(function () { viewHolding(curHoldingId); }); }).catch(function (x) { toast(x.message); }); }
    else if (act === "holddelete") { api("DELETE", "/api/holdings/" + curHoldingId).then(function () { toast("Holding deleted"); location.hash = "#/clients"; }).catch(function (x) { toast(x.message); }); }
    else if (act === "bulkclear") { selected = {}; paintList(); }
    else if (act === "bulkapply") {
      var ids = Object.keys(selected).map(Number); if (!ids.length) return; if (!listState.bulkTo) { toast("Choose who to assign them to."); return; }
      var tgt = listState.bulkTo === "none" ? "Unassigned" : (team.filter(function (u) { return String(u.id) === listState.bulkTo; })[0] || {}).name;
      var names = listState.rows.filter(function (c) { return selected[c.id]; }).map(function (c) { return c.name; });
      openModal("<h2>Reassign " + ids.length + " client" + (ids.length > 1 ? "s" : "") + "?</h2><p>Set the owner to <b>" + esc(tgt) + "</b> for:</p><ul class=\"ul bulklist\">" + names.slice(0, 12).map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + (names.length > 12 ? "<li>and " + (names.length - 12) + " more</li>" : "") + '</ul><p class="muted small">Each change is written to the client’s history.</p><div class="foot"><button class="btn plain" data-act="closemodal">Cancel</button><button class="btn" data-act="bulkconfirm">Reassign</button></div>');
    }
    else if (act === "bulkconfirm") {
      var ids2 = Object.keys(selected).map(Number);
      api("POST", "/api/clients/bulk-assign", { ids: ids2, assigned_to: listState.bulkTo === "none" ? null : Number(listState.bulkTo) }).then(function (r) { closeModal(); selected = {}; listState.bulkTo = ""; toast(r.changed + " client" + (r.changed === 1 ? "" : "s") + " reassigned" + (r.unchanged ? ", " + r.unchanged + " already had that owner" : "")); loadList(); }).catch(function (x) { closeModal(); toast(x.message); });
    }
    else if (act === "assignme") { setAssignee(me.id); }
    else if (act === "editprocs") { editProcs = !editProcs; paintClient("overview", true); }
    else if (act === "saveprocs") {
      var pr = readProcs(b.dataset.pre); if (!pr.length) { toast("Tick at least one procedure."); return; }
      api("PATCH", "/api/clients/" + cur.client.id, { procedures: pr }).then(function () { return api("GET", "/api/clients/" + cur.client.id); }).then(function (r) { cur = r; editProcs = false; paintClient("overview", true); toast("Procedure saved"); }).catch(fail);
    }
    else if (act === "addcontact") { var pf = cur.data.profile = cur.data.profile || {}; pf.contacts = pf.contacts || []; pf.contacts.push({}); touch("profile"); flush("profile").then(function () { paintClient("profile", true); }); }
    else if (act === "delcontact") { cur.data.profile.contacts.splice(Number(b.dataset.i), 1); touch("profile"); flush("profile").then(function () { paintClient("profile", true); }); }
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
    else if (act === "sharecreate" || act === "sharenew") {
      var tr2 = Array.prototype.map.call(document.querySelectorAll(".sh-track:checked"), function (i) { return i.value; });
      if (act === "sharenew" && b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Click again to confirm"; setTimeout(function () { if (b.isConnected) { b.dataset.armed = ""; b.textContent = "Make a new link (stops the old one)"; } }, 3500); return; }
      api("POST", "/api/clients/" + cur.client.id + "/share", { tracks: tr2.length ? tr2 : procs(), days: Number((document.getElementById("sh_days") || {}).value || 30) }).then(function (r) { cur.share = r.share; paintClient("overview", true); toast("Client link ready"); }).catch(fail);
    }
    else if (act === "sharesave") {
      var tr3 = Array.prototype.map.call(document.querySelectorAll(".sh-track:checked"), function (i) { return i.value; });
      api("PUT", "/api/clients/" + cur.client.id + "/share", { tracks: tr3 }).then(function (r) { cur.share = r.share; toast("Sections saved"); }).catch(fail);
    }
    else if (act === "shareoff") {
      if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Click again to turn off"; setTimeout(function () { if (b.isConnected) { b.dataset.armed = ""; b.textContent = "Turn link off"; } }, 3500); return; }
      api("DELETE", "/api/clients/" + cur.client.id + "/share").then(function () { cur.share = null; paintClient("overview", true); toast("Link turned off"); }).catch(fail);
    }
    else if (act === "sharecopy") { copyText(shareUrl()); }
    else if (act === "copystep") {
      var go = function () { copyText(shareUrl(b.dataset.track + "-" + (Number(b.dataset.i) + 1))); };
      if (cur.share) go(); else api("POST", "/api/clients/" + cur.client.id + "/share", { tracks: procs(), days: 30 }).then(function (r) { cur.share = r.share; go(); }).catch(fail);
    }
    else if (act === "ackclient") {
      var cl = Object.assign({}, cur.data.client || {}, { acked: new Date().toISOString() });
      api("PUT", "/api/clients/" + cur.client.id + "/data/client", cl).then(function () { cur.data.client = cl; paintClient("overview", true); toast("Marked as reviewed"); }).catch(fail);
    }
    else if (act === "pickfile") { pickFile(b.dataset.track, b.dataset.doc); }
    else if (act === "delfile") {
      if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Delete?"; b.classList.add("danger"); setTimeout(function () { b.dataset.armed = ""; if (b.isConnected) { b.classList.remove("danger"); b.innerHTML = ic("x", "ic s"); } }, 3000); return; }
      api("DELETE", "/api/files/" + b.dataset.id).then(function () { return api("GET", "/api/clients/" + cur.client.id); }).then(function (r) { cur = r; paintClient(curTab, true); toast("File deleted"); }).catch(fail);
    }
    else if (act === "gostep") { var gc = document.getElementById("sc_" + b.dataset.key); if (gc) { var gb = gc.querySelector(".sb"); if (gb.hidden) { gb.hidden = false; openSteps[b.dataset.key] = true; gc.querySelector(".sbtn").setAttribute("aria-expanded", "true"); } gc.scrollIntoView({ behavior: "smooth", block: "start" }); } }
    else if (act === "togglestep") { var k = b.dataset.key, sb = b.closest(".stepcard").querySelector(".sb"); openSteps[k] = sb.hidden; sb.hidden = !sb.hidden; b.setAttribute("aria-expanded", String(!sb.hidden)); }
    else if (act === "stepset") { setStep(b.dataset.track, Number(b.dataset.i), b.dataset.to); }
    else if (act === "copyel") {
      var text2 = $id(b.dataset.el).textContent, ok2 = function () { toast("Copied. Fill in the [brackets] before sending."); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text2).then(ok2, function () { toast("Couldn’t copy. Select the text and copy it."); }); else toast("Select the text and copy it.");
    }
    else if (act === "openstep") { openSteps[b.dataset.track + b.dataset.i] = true; location.hash = "#/clients/" + cur.client.id + "/" + b.dataset.track; }
    else if (act === "addticket") { var a = cur.data.access = cur.data.access || {}; a.tickets = a.tickets || []; a.tickets.push({ date: today() }); touch("access"); flush("access").then(function () { paintClient("access", true); }); }
    else if (act === "delticket") { cur.data.access.tickets.splice(Number(b.dataset.i), 1); touch("access"); flush("access").then(function () { paintClient("access", true); }); }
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

  var EXT = ".pdf,.png,.jpg,.jpeg,.webp,.heic,.heif,.docx,.xlsx", MAXB = 10 * 1024 * 1024;
  function pickFile(tr, id) {
    var inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.accept = EXT;
    inp.addEventListener("change", function () {
      var files = Array.prototype.slice.call(inp.files); if (!files.length) return;
      var label = docDef(tr, id)[1], ok = 0, chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          if (f.size > MAXB) { toast(f.name + " is over 10 MB."); return; }
          toast("Uploading " + f.name + "…");
          return fetch("/api/clients/" + cur.client.id + "/files?doc=" + encodeURIComponent(tr + ":" + id) + "&name=" + encodeURIComponent(f.name) + "&label=" + encodeURIComponent(label), { method: "POST", headers: { "X-Requested-With": "aligned", "Content-Type": "application/octet-stream" }, body: f })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Upload failed."); ok++; }); })
            .catch(function (e) { toast(f.name + ": " + e.message); return new Promise(function (res) { setTimeout(res, 2200); }); });
        });
      });
      chain.then(function () {
        if (!ok) return;
        var d = cur.data[tr] = cur.data[tr] || {}; d.docs = d.docs || {}; if (d.docs[id] !== "have") { d.docs[id] = "have"; touch(tr); }
        return flush(tr).then(function () { return api("GET", "/api/clients/" + cur.client.id); }).then(function (r) { cur = r; paintClient(curTab, true); toast(ok + (ok === 1 ? " file uploaded" : " files uploaded")); });
      }).catch(function (e) { toast(e.message); });
    });
    inp.click();
  }

  function cmpUpdate() {
    var el = document.getElementById("cmpres"); if (!el) return; var h = cur.data.hader || {}, vd = (cur.data.verify || {}).details || {};
    el.innerHTML = window.NameCheck.compareHtml(window.NameCheck.compare(h.portfolio != null && h.portfolio !== "" ? h.portfolio : vd.name, h.wa));
  }
  function ncUpdate(sec) {
    var el = document.getElementById("ncres"); if (!el) return; var w = cur.data[sec || "whatsapp"] || {}, vd = (cur.data.verify || {}).details || {};
    el.innerHTML = window.NameCheck.html(window.NameCheck.run(w.display || "", w.legal || vd.name || "", w.site || vd.site || ""));
  }
  function copyText(text) {
    var done = function () { toast("Link copied"); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { toast(text); }); else toast(text);
  }
  // Live refresh: when a client works through their link, the team sees it without reloading.
  setInterval(function () {
    if (!me || document.hidden || !modal.hidden || Object.keys(dirty).length || rowDirty) return;
    var ae = document.activeElement; if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    var m = location.hash.match(/^#\/clients\/(\d+)/);
    if (m && cur && String(cur.client.id) === m[1]) {
      api("GET", "/api/clients/" + m[1]).then(function (r) { if (r.client.updated_at !== cur.client.updated_at || (r.share && cur.share && r.share.seen !== cur.share.seen)) { cur = r; paintClient(curTab, true); } }).catch(function () {});
    } else if (/^(#\/clients)?\/?$/.test(location.hash) && document.getElementById("cl") && !listState.q) loadList();
  }, 12000);

  function autoStatus(tr, i, to) {
    var d = cur.data[tr], st = d.status || (tr === "access" || tr === "wname" ? "none" : "not_started"), next = st;
    if (tr === "access") {
      if (to === "active" && st === "none") next = "investigating";
      if (i === 2 && to === "active" && (st === "none" || st === "investigating")) next = "requested";
      if (i === 5 && to === "active") next = "claim";
      var all = TRACKS.access.steps.every(function (_, k) { var s = sst("access", k); return s === "done" || s === "skip"; }); if (all) next = "recovered";
    } else if (tr === "hader") {
      var sd = function (k) { var s = sst("hader", k); return s === "done" || s === "skip"; };
      if (i === 3 && to === "active" && (d.connection || "not_connected") === "not_connected") d.connection = "waiting";
      if (i === 3 && to === "done") { d.connection = "connected"; if (!d.connectedOn) d.connectedOn = today(); }
      if (to === "active" && st === "not_started") next = "checking";
      if (sd(0) && sd(1) && (st === "not_started" || st === "checking")) next = "ready";
      if (TRACKS.hader.steps.every(function (_, k) { return sd(k); })) next = "connected";
    } else if (tr === "wname") {
      if (i === 3 && to === "done" && st === "none") next = "review";
    } else if (tr === "whatsapp") {
      if (to === "active" && st === "not_started") next = "preparing";
      if (i === 3 && to === "done" && (st === "not_started" || st === "preparing")) next = "number";
      if (i === 4 && to === "done" && (st === "not_started" || st === "preparing" || st === "number")) { next = "review"; if (!d.dnstatus || d.dnstatus === "none") d.dnstatus = "review"; }
      var allw = TRACKS.whatsapp.steps.every(function (_, k) { var s = sst("whatsapp", k); return s === "done" || s === "skip"; }); if (allw) next = "live";
    } else {
      if (to === "active" && st === "not_started") next = "gathering";
      if (i === 2 && to === "done" && (st === "not_started" || st === "gathering")) next = "domain";
      if (i === 3 && to === "done" && st !== "approved") next = "submitted";
    }
    if (next !== st) d.status = next;
  }
  function setStep(tr, i, to) {
    var d = cur.data[tr] = cur.data[tr] || {}; d.steps = d.steps || {}; d.steps[i] = to; openSteps[tr + i] = to === "active";
    pendingLog[tr] = (pendingLog[tr] || []).concat([TRACKS[tr].name + ", step " + (i + 1) + " “" + TRACKS[tr].steps[i].t + "”: " + { active: "started", done: "done", skip: "skipped", todo: "reopened" }[to]]);
    autoStatus(tr, i, to); touch(tr); flush(tr).then(function () { paintClient(curTab, true); });
  }

  /* ---------- router ---------- */
  function route() {
    if (!me) return;
    var parts = (location.hash.replace(/^#\/?/, "") || "clients").split("/");
    flushAll();
    if (parts[0] === "clients" && parts[1]) viewClient(parts[1], parts[2]);
    else if (parts[0] === "holdings" && parts[1]) viewHolding(parts[1]);
    else { cur = null; if (parts[0] === "team") viewTeam(); else if (parts[0] === "account") viewAccount(); else viewClients(); }
    var main = document.getElementById("main"); if (main && parts[0] !== "clients") window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  api("GET", "/api/me").then(function (r) { me = r.user; return Promise.all([loadTeam(), loadHoldings()]).then(route); }).catch(function () { showLogin(); });
})();
