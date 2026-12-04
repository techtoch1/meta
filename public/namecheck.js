// WhatsApp display name pre-check. Plain guidance based on common Meta display name rules;
// Meta reviews every name and makes the final decision. Used by the team portal and the client page.
(function () {
  var BRANDS = /\b(whatsapp|facebook|instagram|messenger|meta)\b/i;
  var CLAIMS = /\b(official|verified|authentic|admin|support|customer service)\b/i;
  var GENERIC = ["store", "shop", "restaurant", "cafe", "coffee", "company", "group", "services", "service", "trading", "solutions", "business", "sales", "clinic", "hotel", "salon", "pharmacy", "bakery", "market", "supermarket", "boutique", "gym", "school", "center", "centre", "the", "and", "my", "our"];
  var STOP = ["the", "and", "ltd", "llc", "sal", "sarl", "inc", "co", "company", "group", "trading", "for", "www", "com", "net", "org", "lb", "https", "http"];
  function tokens(s) { return String(s || "").toLowerCase().replace(/https?:\/\//g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter(function (w) { return w.length >= 3 && STOP.indexOf(w) < 0; }); }
  function run(name, legal, site) {
    var n = String(name || "").trim(), items = [], add = function (lvl, text) { items.push({ level: lvl, text: text }); };
    if (!n) return { verdict: "none", items: [{ level: "warn", text: "Type the display name you want to use." }] };
    if (n.length < 3) add("bad", "Too short. Use the business’s real name.");
    else if (n.length > 50) add("warn", "Very long. Shorter names, close to the business’s real name, are easier to approve.");
    if (/(https?:|www\.|\.com\b|\.net\b|\.org\b|\.lb\b|@)/i.test(n)) add("bad", "Remove web addresses and email addresses from the name.");
    if (/\d{6,}/.test(n.replace(/[\s\-().+]/g, ""))) add("bad", "Remove phone numbers from the name.");
    if (BRANDS.test(n)) add("bad", "Names can’t include Meta brand words such as WhatsApp, Facebook or Instagram.");
    if (CLAIMS.test(n)) add("warn", "Words like “official”, “verified” or “support” are usually rejected. Meta decides who may use them.");
    if (/[^\p{L}\p{N}\s.,&'’\-]/u.test(n)) add("bad", "Remove emojis and special characters. Use letters, numbers, spaces and basic punctuation only.");
    var letters = n.replace(/[^\p{L}]/gu, "");
    if (letters.length > 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) add("warn", "All capital letters. Use normal capitalisation (short acronyms are fine).");
    if (letters && letters === letters.toLowerCase() && letters !== letters.toUpperCase()) add("warn", "No capital letters. Start each main word with a capital.");
    if (/(.)\1{3,}/u.test(n)) add("warn", "Repeated characters look unnatural.");
    var words = tokens(n), plain = n.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (plain.length && plain.every(function (w) { return GENERIC.indexOf(w) >= 0; })) add("bad", "Too generic. It must be the business’s own name, not just a type of business.");
    var biz = tokens(legal).concat(tokens(site));
    if (!biz.length) add("warn", "Add the legal business name and website below so the match can be checked.");
    else if (words.length && !words.some(function (w) { return biz.some(function (b) { return b.indexOf(w) >= 0 || w.indexOf(b) >= 0; }); })) add("warn", "Doesn’t match the legal name or website. Meta compares the name with the business’s website and public presence.");
    else if (biz.length) add("ok", "Matches the business name or website.");
    var bad = items.some(function (i) { return i.level === "bad"; }), warn = items.some(function (i) { return i.level === "warn"; });
    if (!bad && !warn) add("ok", "No problems found by this pre-check.");
    return { verdict: bad ? "bad" : warn ? "warn" : "ok", items: items };
  }
  function html(r) {
    var label = { ok: "Looks good", warn: "Check these", bad: "Likely to be rejected", none: "" }[r.verdict], cls = { ok: "ok", warn: "warn", bad: "bad", none: "none" }[r.verdict];
    return (label ? '<span class="chip ' + cls + '">' + label + "</span>" : "") + '<ul class="nclist">' + r.items.map(function (i) { return '<li class="' + i.level + '">' + String(i.text).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }) + "</li>"; }).join("") + "</ul>" +
      '<p class="muted small">This is a pre-check from common display name rules. Meta reviews every name and makes the final decision.</p>';
  }
  // Strict comparison: the business portfolio name and the WhatsApp business name must be exactly the same.
  function compare(a, b) {
    a = String(a || ""); b = String(b || "");
    if (!a.trim() || !b.trim()) return { verdict: "none", text: "Enter both names to compare them." };
    if (a === b) return { verdict: "ok", text: "The names are exactly the same." };
    if (a.trim() === b.trim()) return { verdict: "bad", text: "Not exact: one has extra spaces at the start or end." };
    if (a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim()) return { verdict: "bad", text: "Not exact: the spacing between words differs." };
    if (a.trim().toLowerCase() === b.trim().toLowerCase()) return { verdict: "bad", text: "Not exact: the capital letters differ." };
    var plain = function (s) { return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""); };
    if (plain(a) === plain(b)) return { verdict: "bad", text: "Not exact: the punctuation or spacing differs." };
    return { verdict: "bad", text: "Not exact: these are different names." };
  }
  function compareHtml(r) {
    var cls = { ok: "ok", bad: "bad", none: "none" }[r.verdict], lab = { ok: "Exact match", bad: "Does not match", none: "" }[r.verdict];
    return (lab ? '<span class="chip ' + cls + '">' + lab + "</span> " : "") + '<span class="muted">' + String(r.text).replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }) + "</span>";
  }
  window.NameCheck = { run: run, html: html, compare: compare, compareHtml: compareHtml };
})();
