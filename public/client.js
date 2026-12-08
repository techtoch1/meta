(function () {
  "use strict";
  var root = document.getElementById("root"), toastEl = document.getElementById("toast");
  var token = (location.pathname.match(/^\/c\/([\w-]+)/) || [])[1], D = null, pending = {}, saveT = null, busy = false;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ic(n, c) { return '<svg class="' + (c || "ic") + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }
  function toast(t) { toastEl.textContent = t; toastEl.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.hidden = true; }, 2800); }
  function ago(iso) { if (!iso) return ""; var s = (Date.now() - Date.parse(iso)) / 1000; if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago"; return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); }
  function fmtSize(n) { return n < 1024 ? n + " B" : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
  var appVer = null;
  function checkVer(r) { var v = r.headers.get("X-App-Version"); if (!v) return; if (appVer === null) appVer = v; else if (v !== appVer && !Object.keys(pending).length) location.reload(); }
  function api(method, path, body, raw) {
    return fetch("/api/public/" + token + path, { method: method, headers: raw ? { "X-Requested-With": "aligned", "Content-Type": "application/octet-stream" } : { "X-Requested-With": "aligned", "Content-Type": "application/json" }, body: raw || (body ? JSON.stringify(body) : undefined) })
      .then(function (r) { checkVer(r); return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || "Something went wrong."); e.status = r.status; throw e; } return j; }); });
  }
  function get(path) { return path.split(".").reduce(function (a, p) { return a == null ? undefined : a[p]; }, D); }
  function setLocal(path, v) { var ps = path.split("."), x = D; for (var i = 0; i < ps.length - 1; i++) { if (x[ps[i]] == null) x[ps[i]] = {}; x = x[ps[i]]; } x[ps[ps.length - 1]] = v; }

  var BS = "https://business.facebook.com/settings", HELP = "https://www.facebook.com/business/help";
  var WHOSET = { former: "a former employee", agency: "an agency or freelancer", developer: "our website developer", family: "a family member or friend" };
  var C = {
    access: { icon: "key", title: "Get back into your business Page", lead: "Work through these steps. Most cases are solved at step 2 or 3 without contacting Meta.",
      warn: "Never pay anyone who promises to “recover” your Page for a fee, or who asks for your password or a code. Only Meta can give a Page back, and these offers are almost always scams.",
      docs: [],
      steps: [
        { t: "Write down your Page details", w: "client", why: "The Page name, its web address (the link you see in your browser) and, if you can find it, the Page ID.", inputs: [["access.page", "Page link or ID"]] },
        { t: "Try to find who the current admin is", w: "client", why: "Ask former staff, old agencies and your web developer. Search your company email for old messages from facebookmail.com about Page roles.", path: ["Page", "About", "Page transparency"], who: true },
        { t: "Try asking for access first", w: "both", why: "Send a request from your own business account. Any active admin receives it.", path: ["Business settings", "Accounts", "Pages", "Add", "Request access"], link: ["Open Business Settings", BS],
          tpl: function (n) { return "Hi [their name],\n\nWe are getting full control of " + n + "’s Facebook and Instagram business pages. Could you please:\n\n1. Open the Page and go to Settings, then Page access.\n2. Add [name of the person who will manage it] with full control.\n3. Tell us once it’s done.\n\nThank you."; } },
        { t: "Prepare the owner’s Facebook profile", w: "client", why: "The claim must come from the owner or an authorised person, with their real name, two-step login on, and no restrictions. Aligned can prepare everything, but we can’t submit it for you: Meta only accepts it from you." },
        { t: "Submit the claim to Meta support", w: "both", why: "Include your IDs and a short explanation of what happened. Aligned will give you the exact text to paste.", link: ["Open Meta Business Help Centre", HELP],
          tpl: function (n) { return "Hello,\n\nI am the [owner / authorised representative] of " + n + ". The Facebook Page [Page link] was set up by someone who no longer works with us (left in [month and year]). We can’t reach them, and nobody at our company has admin access any more.\n\nPlease give my profile ([link to my Facebook profile]) admin access to the Page.\n\nThank you,\n[Name]\n" + n; } },
        { t: "Follow up until it is resolved", w: "aligned", why: "Tickets are often closed automatically. Aligned reopens them and keeps track of every ticket number and date. You don’t need to do anything here." },
        { t: "Lock it down once you are back in", w: "both", why: "Add a backup admin, turn on two-step login, and move the Page into your company’s business account.", path: ["Business settings", "People", "Add"], link: ["Open Business Settings", BS] }
      ] },
    verify: { icon: "badge", title: "Get your business verified", lead: "Five steps. Verification proves to Meta that your business is real, and unlocks higher limits and the WhatsApp business tools.",
      docs: [["vreg", "Commercial registration", "Shows your legal business name.", "building"], ["vbill", "A recent utility bill or bank statement", "Shows your business name and address.", "doc"], ["vphone", "A phone number in the business’s name", "One that can receive a call or text.", "phone"], ["vsite", "A website with your business name and contact details", "It should look like a real business.", "globe"], ["vmail", "A work email on your website’s address", "For example name@yourcompany.com.", "mail"]],
      steps: [
        { t: "Gather your business papers", w: "client", why: "Collect these before you start. It saves a lot of time.", docs: ["vreg", "vbill", "vphone", "vsite", "vmail"] },
        { t: "Make every detail match exactly", w: "client", why: "The most common reason Meta says no is a small difference between documents. Fill in the card below, then use these exact words everywhere.", details: true },
        { t: "Connect your website address to your business account", w: "aligned", why: "This proves the website is yours. It needs a small text record added to your website’s settings. Aligned does this for you, so there is nothing to do here.", path: ["Business settings", "Brand safety", "Domains", "Add"] },
        { t: "Start the verification", w: "both", why: "Meta walks you through uploading your papers. Take your time and type your details exactly as on the documents.", path: ["Business settings", "Security Center", "Start verification"], link: ["Open Business Settings", BS] },
        { t: "Wait for Meta’s answer", w: "aligned", why: "Meta replies by email. It often takes a few days, sometimes longer. Check your spam folder. If it says no, don’t panic: Aligned will help you fix the mismatch it mentions and try again." }
      ] },
    whatsapp: { icon: "chat", title: "Get your WhatsApp Business number connected", lead: "Aligned does the technical setup. You decide the name customers see, add your number, and add a payment method.",
      docs: [["wname", "Evidence of your display name", "A website, social page or registration that shows the name exactly as it will appear.", "globe"], ["wopt", "How customers agree to receive messages", "For example a form, a checkbox or a QR code flow.", "doc"], ["wlogo", "Your logo as a square image", "It becomes your WhatsApp profile photo.", "building"]],
      steps: [
        { t: "Make sure your business is verified", w: "both", why: "Meta needs your business to be verified before a WhatsApp number can reach its full limits. If it isn’t verified yet, Aligned will take you through that first." },
        { t: "Choose your WhatsApp display name", w: "client", why: "This is the name customers see. It should be your real business name, written the way it appears on your website. Type it below and we check it straight away.", inputs: [["whatsapp.display", "Display name"], ["whatsapp.legal", "Legal business name"], ["whatsapp.site", "Website"]], nc: true, docs: ["wname"] },
        { t: "Create your WhatsApp Business account", w: "aligned", why: "Aligned creates it inside your own business account, so you own it. There is nothing to do here." },
        { t: "Add your phone number", w: "client", why: "Use a number that can receive an SMS or a voice call. If it is already used on WhatsApp, tell us: it usually has to be disconnected first. Meta sends a one-time code, so be ready to read it out.", inputs: [["whatsapp.number", "WhatsApp phone number (with country code)"]] },
        { t: "We submit the display name to Meta", w: "aligned", why: "Meta reviews the name, usually within a few days. The result shows here.", dn: true },
        { t: "Connect your number to the WhatsApp Business API", w: "aligned", why: "Aligned does the technical setup. There is nothing to do here." },
        { t: "Secure access for your systems", w: "aligned", why: "Aligned sets up secure access and keeps the keys safe. You never need to handle a technical token." },
        { t: "Set up message delivery", w: "aligned", why: "Aligned connects incoming messages so they reach your team or your assistant." },
        { t: "Add a payment method", w: "client", why: "Conversations are billed to your WhatsApp account. Add your own card in Meta when Aligned asks. Never send card details to anyone, including us.", path: ["WhatsApp Manager", "Payment methods"], link: ["Open Business Settings", BS] },
        { t: "Prepare for your first messages", w: "both", why: "Customers must agree to receive messages. Upload how they agree, and your logo as a square image. Aligned creates the message templates and sends a test.", docs: ["wopt", "wlogo"] }
      ] },
    wname: { icon: "chat", title: "Get your WhatsApp name approved", lead: "The name customers see on WhatsApp is reviewed by Meta. Pick it carefully, check it here, and add some evidence.",
      docs: [["nproof", "Evidence of your display name", "A website, social page or registration that shows the name exactly as it will appear.", "globe"]],
      steps: [
        { t: "Check your business is verified in Meta", w: "both", why: "Name approval and messaging limits usually go more smoothly with a verified business. If yours isn’t, Aligned will take you through that too." },
        { t: "Choose your WhatsApp display name", w: "client", why: "It should be your real business name, written the way it appears on your website. Type it below and we check it straight away.", inputs: [["wname.display", "Display name"], ["wname.legal", "Legal business name"], ["wname.site", "Website"], ["wname.number", "WhatsApp phone number (with country code)"]], nc: true },
        { t: "Add evidence that the name matches your business", w: "client", why: "Meta compares the name with your business’s public presence. Upload a website page, social page or registration that shows the name exactly as it will appear.", docs: ["nproof"] },
        { t: "We submit the name to Meta", w: "aligned", why: "Aligned submits it on your WhatsApp number. There is nothing to do here." },
        { t: "Meta’s decision", w: "aligned", why: "Meta usually answers within a few days. The result shows here.", dn: true },
        { t: "If the name is rejected", w: "both", why: "We use the reason Meta gives, adjust the name or the evidence together with you, and resubmit." }
      ] },
    hader: { icon: "badge", title: "Get ready for Hader onboarding", lead: "Two things need to be true before we start: you have full access to your business portfolio, and your business name is exactly the same on WhatsApp. Then we connect your WhatsApp to Hader.",
      docs: [],
      steps: [
        { t: "Make sure you have full access to your business portfolio", w: "client", why: "You need full control (admin) of your business portfolio. Open it, go to People, and check your name shows full control. If it doesn’t, tell us and we’ll help you get it.", path: ["Business settings", "Users", "People"], link: ["Open Business Settings", BS] },
        { t: "Use the exact same business name on WhatsApp", w: "client", why: "Your business name on WhatsApp must be exactly the same as on your business portfolio: the same spelling, spacing, capital letters and punctuation. Type both below and we check them straight away.", inputs: [["hader.portfolio", "Business name on your business portfolio"], ["hader.wa", "Business name on WhatsApp"]], cmp: true },
        { t: "We create your Hader account", w: "aligned", why: "Aligned creates your own Hader workspace using your business name. There is nothing to do here." },
        { t: "Scan the QR code with your WhatsApp", w: "both", why: "This connects your WhatsApp to Hader. We show you a QR code. On your phone, open WhatsApp, go to Linked devices, tap Link a device, and scan it. We do this together, so you don’t need to prepare anything.", path: ["Your phone", "WhatsApp", "Linked devices", "Link a device"] }
      ] },
    health: { icon: "shield", title: "Check that your accounts are safe", lead: "Six quick questions. If you’re not sure, choose “Not sure” and Aligned will help you check.",
      qs: [["Can at least two people in your company fully manage your Page?", "Add a second admin so one person leaving never locks you out."], ["Does your own company’s business account own your Page, Instagram and ad account?", "If an agency or old employee owns them, you could lose them."], ["Have people who left, and old agencies, been removed from your accounts?", "Remove anyone you don’t recognise or who no longer works with you."], ["Is two-step login turned on for everyone who manages your accounts?", "This stops most account thefts."], ["Has Meta verified your business?", "Verification unlocks higher limits and WhatsApp business tools."], ["Is the contact email on your business account a company email?", "Not a personal Gmail or a former employee’s mailbox."]] }
  };
  var DET = [["name", "Legal business name", "Exactly as on your commercial registration"], ["addr", "Business address", "Exactly as on your utility bill"], ["phone", "Business phone number", "With country code"], ["site", "Website", "For example https://yourcompany.com"], ["mail", "Work email", "On your website’s address"]];
  var open = {};

  /* ---------- saving ---------- */
  function say(t, bad) { var e = document.getElementById("csaved"); if (e) { e.textContent = t; e.className = "csaved" + (bad ? " bad" : ""); } }
  function queue(path, v) { setLocal(path.replace(/^client\.steps\./, "input.steps."), v); pending[path] = v; say("Saving…"); clearTimeout(saveT); saveT = setTimeout(flush, 600); }
  function flush() {
    clearTimeout(saveT); var set = pending; pending = {}; if (!Object.keys(set).length) return Promise.resolve();
    return api("POST", "/save", { set: set }).then(function () { say("All changes saved"); }).catch(function (e) { Object.keys(set).forEach(function (k) { if (!(k in pending)) pending[k] = set[k]; }); say("Couldn’t save: " + e.message, true); });
  }
  window.addEventListener("beforeunload", function (e) { if (Object.keys(pending).length) { flush(); e.preventDefault(); } });

  /* ---------- rendering ---------- */
  function stepStatus(tr, i) { var v = (get(tr + ".steps") || {})[i]; return v === true ? "done" : v; } // team side: done | active | skip
  function mine(tr, i) { return !!((get("input.steps") || {})[tr] || {})[i]; }
  function docState(tr, id) { return (get(tr + ".docs") || {})[id] === "have" ? "have" : "need"; }
  function filesFor(tr, id) { return (D.files || []).filter(function (f) { return f.doc === tr + ":" + id; }); }
  function docCard(tr, d) {
    var fl = filesFor(tr, d[0]), have = docState(tr, d[0]) === "have", n = "dc_" + tr + d[0];
    var files = fl.length ? '<ul class="files">' + fl.map(function (f) { return '<li><a href="/api/public/' + token + "/files/" + f.id + '" download>' + esc(f.name) + '</a><span class="muted small">' + fmtSize(f.size) + " · " + ago(f.at) + '</span><button class="btn plain sm" type="button" data-act="delfile" data-id="' + f.id + '" aria-label="Delete ' + esc(f.name) + '">' + ic("x", "ic s") + "</button></li>"; }).join("") + "</ul>" : "";
    return '<div class="docrow' + (have ? " have" : "") + '"><span class="dicon">' + ic(d[3], "ic l") + '</span><div class="dmain"><div class="t">' + esc(d[1]) + '</div><div class="d">' + esc(d[2]) + "</div>" + files + '<div class="docactions"><button class="btn ghost sm" type="button" data-act="pickfile" data-track="' + tr + '" data-doc="' + d[0] + '">' + ic("plus", "ic s") + "Upload a photo or file</button></div></div>" +
      '<div class="seg" role="radiogroup" aria-label="Do you have ' + esc(d[1]) + '?"><input type="radio" id="' + n + 'n" name="' + n + '" data-set="' + tr + ".docs." + d[0] + '" value="need"' + (!have ? " checked" : "") + '><label class="n" for="' + n + 'n">Not yet</label><input type="radio" id="' + n + 'y" name="' + n + '" data-set="' + tr + ".docs." + d[0] + '" value="have"' + (have ? " checked" : "") + '><label class="y" for="' + n + 'y">I have it</label></div></div>';
  }
  function stepCard(tr, i) {
    var s = C[tr].steps[i], key = tr + "-" + (i + 1), ts = stepStatus(tr, i), mdone = mine(tr, i), confirmed = ts === "done";
    var isOpen = open[key] !== undefined ? open[key] : (!confirmed && !mdone && s.w !== "aligned" && firstOpen(tr) === i);
    var chipW = { client: ["You do this", "info"], aligned: ["Aligned does this", "none"], both: ["Together", "warn"] }[s.w];
    var state = confirmed ? ["Confirmed by Aligned", "ok"] : ts === "active" ? ["Aligned is on it", "warn"] : mdone ? ["You marked this done", "ok"] : ["To do", "none"];
    var body = "<p>" + esc(s.why) + "</p>";
    if (s.path) body += '<div class="path">' + s.path.map(function (p, j) { return (j ? '<svg class="ic s" aria-hidden="true"><use href="#i-chev"/></svg>' : "") + "<span>" + esc(p) + "</span>"; }).join("") + "</div>";
    if (s.link) body += '<p><a class="btn ghost sm" href="' + esc(s.link[1]) + '" target="_blank" rel="noopener noreferrer">' + esc(s.link[0]) + " " + ic("ext", "ic s") + "</a></p>";
    if (s.tpl) body += '<h4>Message to send (fill in the [brackets])</h4><div class="msg" id="tpl_' + key + '">' + esc(s.tpl(D.client.name)) + '</div><p><button class="btn ghost sm" data-act="copyel" data-el="tpl_' + key + '">Copy message</button></p>';
    if (s.inputs) body += '<div class="fieldgrid">' + s.inputs.map(function (x) { return '<div class="field"><label for="in_' + x[0] + '">' + esc(x[1]) + '</label><input type="text" id="in_' + x[0] + '" data-set="' + x[0] + '" value="' + esc(get(x[0]) || "") + '"></div>'; }).join("") + "</div>";
    if (s.cmp) body += '<div id="cmpres" class="ncbox">' + window.NameCheck.compareHtml(window.NameCheck.compare(get("hader.portfolio"), get("hader.wa"))) + "</div>";
    if (s.nc) body += '<div id="ncres" class="ncbox">' + window.NameCheck.html(window.NameCheck.run(get(tr + ".display") || "", get(tr + ".legal") || "", get(tr + ".site") || "")) + "</div>";
    if (s.dn) { var dn = (tr === "wname" ? (D.wname && D.wname.status) : (D.whatsapp && D.whatsapp.dnstatus)) || "none"; body += '<p><span class="chip ' + ({ none: "none", review: "warn", approved: "ok", rejected: "bad" }[dn]) + '">' + ({ none: "Not submitted yet", review: "Meta is reviewing the name", approved: "Name approved", rejected: "Name needs changing" }[dn]) + "</span></p>"; }
    if (s.who) body += '<div class="fieldgrid"><div class="field"><label for="in_who">Who set the Page up?</label><select id="in_who" data-set="access.who">' + [["", "Not sure"], ["former", "A former employee"], ["agency", "An agency or freelancer"], ["developer", "Our website developer"], ["family", "A family member or friend"]].map(function (o) { return '<option value="' + o[0] + '"' + ((get("access.who") || "") === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + '</select></div><div class="field"><label for="in_contact">How can they be reached? (phone, WhatsApp or email)</label><input type="text" id="in_contact" data-set="access.contact" value="' + esc(get("access.contact") || "") + '"></div></div>';
    if (s.details) body += '<div class="fieldgrid">' + DET.map(function (x) { return '<div class="field"><label for="dt_' + x[0] + '">' + x[1] + '</label><input type="text" id="dt_' + x[0] + '" data-set="verify.details.' + x[0] + '" value="' + esc(get("verify.details." + x[0]) || "") + '"><small class="muted">' + x[2] + "</small></div>"; }).join("") + "</div>";
    if (s.docs) body += "<h4>Documents for this step</h4>" + s.docs.map(function (id) { return docCard(tr, C[tr].docs.filter(function (d) { return d[0] === id; })[0]); }).join("");
    if (s.w !== "aligned") body += '<label class="tick" for="tk_' + key + '"><input type="checkbox" id="tk_' + key + '" data-set="client.steps.' + tr + "." + i + '"' + (mdone ? " checked" : "") + "> I’ve done this</label>";
    return '<div class="stepcard' + (confirmed ? " done" : mdone ? " mine-done" : ts === "active" ? " active" : "") + '" id="step-' + key + '"><div class="sh"><button type="button" class="sbtn" data-act="toggle" data-key="' + key + '" aria-expanded="' + isOpen + '"><span class="num">' + (confirmed || mdone ? ic("check", "ic s") : i + 1) + '</span><span class="tt">' + esc(s.t) + '</span></button><span class="chip ' + chipW[1] + ' who">' + chipW[0] + '</span><span class="chip ' + state[1] + '">' + state[0] + '</span></div><div class="sb" ' + (isOpen ? "" : "hidden") + ">" + body + "</div></div>";
  }
  function firstOpen(tr) { for (var i = 0; i < C[tr].steps.length; i++) { if (C[tr].steps[i].w !== "aligned" && stepStatus(tr, i) !== "done" && !mine(tr, i)) return i; } return -1; }
  function stepSt(tr, i) { return stepStatus(tr, i) === "done" || mine(tr, i) ? "done" : stepStatus(tr, i) === "active" ? "active" : "todo"; }
  function progress(tr) {
    var n = C[tr].steps.length, d = 0, here = -1, nodes = ""; for (var i = 0; i < n; i++) { if (stepSt(tr, i) === "done") d++; else if (here < 0) here = i; }
    for (var m = 0; m < n; m++) { var sm = stepSt(tr, m); nodes += (m ? '<span class="wfl ' + (stepSt(tr, m - 1) === "done" ? "done" : "") + '"></span>' : "") + '<button type="button" class="wfn ' + sm + (m === here ? " here" : "") + '" data-act="gostep" data-key="' + tr + "-" + (m + 1) + '"><span class="wfc">' + (sm === "done" ? ic("check", "ic s") : m + 1) + '</span><span class="wft">' + esc(C[tr].steps[m].t) + "</span></button>"; }
    return '<div class="stepper" role="group" aria-label="Steps">' + nodes + '</div><p class="stepsum">' + d + " of " + n + " steps done" + (d === n ? " · All done" : here >= 0 ? " · Next: step " + (here + 1) : "") + "</p>";
  }
  function section(tr) {
    var c = C[tr], html = '<section class="section" id="' + tr + '"><div class="tone"><span class="tic">' + ic(c.icon, "ic xl") + "</span><div><h2>" + esc(c.title) + "</h2><p>" + esc(c.lead) + "</p></div></div>";
    if (c.warn) html += '<div class="warnbox">' + ic("warn") + "<p><b>Be careful.</b> " + esc(c.warn) + "</p></div>";
    if (tr === "health") {
      html += c.qs.map(function (q, i) { var v = (get("health.answers") || {})[i] || "", n = "hq" + i; function r(val, cls, lab) { return '<input type="radio" id="' + n + val + '" name="' + n + '" data-set="health.answers.' + i + '" value="' + val + '"' + (v === val ? " checked" : "") + '><label class="' + cls + '" for="' + n + val + '">' + lab + "</label>"; }
        return '<div class="q"><div><b>' + (i + 1) + ". " + esc(q[0]) + '</b><div class="why">' + esc(q[1]) + '</div></div><div class="seg" role="radiogroup" aria-label="Question ' + (i + 1) + '">' + r("y", "y", "Yes") + r("n", "n", "No") + r("u", "u", "Not sure") + "</div></div>"; }).join("");
    } else html += progress(tr) + '<div class="wf">' + c.steps.map(function (s, i) { return stepCard(tr, i); }).join("") + "</div>";
    return html + "</section>";
  }
  function render() {
    var first = (D.client.contact || "").split(" ")[0] || "there", t = D.tracks.filter(function (x) { return C[x]; });
    var sub = D.input && D.input.submitted;
    root.innerHTML = '<div class="cwrap cp"><div class="ctop"><div><img class="logo-lt" src="/assets/logo-light.svg" alt="ALIGNED"><img class="logo-dk" src="/assets/logo-dark.svg" alt="ALIGNED"></div><span class="csaved" id="csaved" role="status"></span></div>' +
      "<h1>Hello " + esc(first) + ", let’s get " + esc(D.client.name) + " sorted.</h1><p class=\"lede\">Work through the steps below at your own pace, or together with Aligned in a meeting. Everything you tick, type or upload goes straight to the Aligned team.</p>" +
      t.map(section).join("") +
      '<div class="sendbox"><h2>Done for now?</h2><p>Tap the button so the Aligned team knows to review what you have added. You can come back to this page any time and send another update.</p><button class="btn" data-act="submit">Send my update to Aligned</button>' + (sub ? '<p class="mini" id="sentline">Last sent ' + ago(sub) + ".</p>" : '<p class="mini" id="sentline"></p>') + "</div>" +
      '<p class="mini foot2">Never share your Facebook password or a login code with anyone, including us. Aligned, Hazmieh, Beirut, Lebanon · aligned-tech.com</p></div>';
    document.querySelectorAll(".pbar i").forEach(function (i) { i.style.width = i.dataset.w + "%"; });
  }
  function error(msg) { root.innerHTML = '<div class="center"><div class="box"><img class="logo-lt" src="/assets/logo-light.svg" alt="ALIGNED" width="180"><img class="logo-dk" src="/assets/logo-dark.svg" alt="ALIGNED" width="180"><h1>' + esc(msg) + '</h1><p class="muted">Please contact the Aligned team and they will send you a fresh link.</p></div></div>'; }

  /* ---------- events ---------- */
  document.addEventListener("input", function (e) {
    var t = e.target; if (t.dataset && t.dataset.set && t.type === "text") { queue(t.dataset.set, t.value); if (/^hader\.(portfolio|wa)$/.test(t.dataset.set)) { var ce = document.getElementById("cmpres"); if (ce) ce.innerHTML = window.NameCheck.compareHtml(window.NameCheck.compare(get("hader.portfolio"), get("hader.wa"))); }
      var mm = t.dataset.set.match(/^(whatsapp|wname)\.(display|legal|site)$/); if (mm) { var el = document.getElementById("ncres"); if (el) el.innerHTML = window.NameCheck.html(window.NameCheck.run(get(mm[1] + ".display") || "", get(mm[1] + ".legal") || "", get(mm[1] + ".site") || "")); } }
  });
  document.addEventListener("change", function (e) {
    var t = e.target; if (!t.dataset || !t.dataset.set) return;
    if (t.type === "checkbox") { queue(t.dataset.set, t.checked); var c = t.closest(".stepcard"); if (c) c.classList.toggle("mine-done", t.checked); setTimeout(function () { flush().then(rerender); }, 700); }
    else if (t.type === "radio") { if (!t.checked) return; queue(t.dataset.set, t.value); var dr = t.closest(".docrow"); if (dr) dr.classList.toggle("have", t.value === "have"); }
    else queue(t.dataset.set, t.value);
  });
  function rerender() { var y = window.scrollY; render(); window.scrollTo(0, y); }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]"); if (!b) return; var act = b.dataset.act;
    if (act === "toggle") { var sb = b.closest(".stepcard").querySelector(".sb"); open[b.dataset.key] = sb.hidden; sb.hidden = !sb.hidden; b.setAttribute("aria-expanded", String(!sb.hidden)); }
    else if (act === "gostep") { var gc = document.getElementById("step-" + b.dataset.key); if (gc) { var gb = gc.querySelector(".sb"); if (gb.hidden) { gb.hidden = false; open[b.dataset.key] = true; gc.querySelector(".sbtn").setAttribute("aria-expanded", "true"); } gc.scrollIntoView({ behavior: "smooth", block: "start" }); } }
    else if (act === "copyel") { var text = document.getElementById(b.dataset.el).textContent, ok = function () { toast("Copied. Fill in the [brackets] before sending."); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { toast("Select the text and copy it."); }); else toast("Select the text and copy it."); }
    else if (act === "pickfile") pickFile(b.dataset.track, b.dataset.doc);
    else if (act === "delfile") {
      if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Delete?"; b.classList.add("danger"); setTimeout(function () { if (b.isConnected) { b.dataset.armed = ""; b.classList.remove("danger"); b.innerHTML = ic("x", "ic s"); } }, 3000); return; }
      api("DELETE", "/files/" + b.dataset.id).then(reload).then(function () { toast("File deleted"); }).catch(function (x) { toast(x.message); });
    }
    else if (act === "submit") {
      b.disabled = true; flush().then(function () { return api("POST", "/submit"); }).then(function (r) { D.input = D.input || {}; D.input.submitted = r.submitted; var l = document.getElementById("sentline"); if (l) l.textContent = "Sent just now. Thank you! The Aligned team can see your update."; toast("Sent to Aligned. Thank you!"); }).catch(function (x) { toast(x.message); }).then(function () { b.disabled = false; });
    }
  });
  function pickFile(tr, id) {
    var inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.accept = ".pdf,.png,.jpg,.jpeg,.webp,.heic,.heif,.docx,.xlsx";
    inp.addEventListener("change", function () {
      var files = Array.prototype.slice.call(inp.files), ok = 0, chain = Promise.resolve();
      files.forEach(function (f) { chain = chain.then(function () {
        if (f.size > 10 * 1048576) { toast(f.name + " is over 10 MB."); return; }
        toast("Uploading " + f.name + "…");
        return api("POST", "/files?doc=" + encodeURIComponent(tr + ":" + id) + "&name=" + encodeURIComponent(f.name), null, f).then(function () { ok++; }).catch(function (e) { toast(f.name + ": " + e.message); return new Promise(function (r) { setTimeout(r, 2200); }); });
      }); });
      chain.then(function () { if (ok) return reload().then(function () { toast(ok + (ok === 1 ? " file uploaded" : " files uploaded")); }); });
    });
    inp.click();
  }
  function reload() { return flush().then(function () { return api("GET", ""); }).then(function (r) { D = r; rerender(); }); }

  /* ---------- start + live refresh ---------- */
  api("GET", "").then(function (r) {
    D = r; render();
    var m = location.hash.match(/^#(access|verify|whatsapp|wname|hader|health)(?:-(\d+))?$/);
    if (m) { var el = document.getElementById(m[2] ? "step-" + m[1] + "-" + m[2] : m[1]); if (el) { if (m[2]) { open[m[1] + "-" + m[2]] = true; el.querySelector(".sb").hidden = false; el.querySelector(".sbtn").setAttribute("aria-expanded", "true"); el.classList.add("focus"); } el.scrollIntoView({ behavior: "smooth", block: "start" }); } }
  }).catch(function (e) { error(e.status === 410 ? "This link has expired." : "This link isn’t valid."); });
  setInterval(function () {
    if (!D || document.hidden || Object.keys(pending).length) return;
    var ae = document.activeElement; if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    api("GET", "").then(function (r) { if (JSON.stringify(r) !== JSON.stringify(D)) { D = r; rerender(); } }).catch(function () {});
  }, 15000);
})();
