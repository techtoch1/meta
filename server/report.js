// Pure mapping: raw Graph API data -> checklist rows (Section A) and suggested results (Sections B-E).
// No network here, so it can be tested with fixtures. A field the API did not return is `undefined`,
// and the matching check is left for a person to mark.

const AD_STATUS = {
  1: "Active", 2: "Disabled", 3: "Unsettled (payment due)", 7: "Pending risk review", 8: "Pending settlement",
  9: "In grace period", 100: "Pending closure", 101: "Closed", 201: "Any active", 202: "Any closed",
};
const list = (x) => (Array.isArray(x) ? x : []);
const names = (xs, f = (x) => x.name) => xs.map(f).filter(Boolean).join("; ");
const ids = (xs) => xs.map((x) => x.id).join("; ");
const DAY = 86400000;

export function buildReport(raw, now = Date.now()) {
  const biz = raw.business || {};
  const bizName = biz.name || "";
  const g = (k) => list(raw[k]); // arrays; failed edges are in raw.errors
  const failed = new Set(Object.keys(raw.errors || {}));
  const s = {}; // suggestions: id -> {result, note}
  const sug = (id, result, note) => { s[id] = { result: result || null, note: note || "" }; };
  const known = (...edges) => edges.every((e) => !failed.has(e));

  const pagesOwned = g("owned_pages"), pagesClient = g("client_pages");
  const igOwned = g("owned_instagram_accounts"), igClient = g("client_instagram_accounts");
  const adsOwned = g("owned_ad_accounts"), adsClient = g("client_ad_accounts");
  const wabas = g("owned_whatsapp_business_accounts"), wabasClient = g("client_whatsapp_business_accounts");
  const numbers = g("phone_numbers");
  const pixels = g("owned_pixels"), domains = g("owned_domains"), catalogs = g("owned_product_catalogs");
  const users = g("business_users"), systemUsers = g("system_users"), partners = g("agencies");

  const row = (own, ext) => ({
    name: names([...own, ...ext]),
    id: ids([...own, ...ext]),
    owner: own.length && !ext.length ? bizName : ext.length ? (own.length ? bizName + " + other portfolio(s)" : "Another portfolio (client access only)") : "",
    control: own.length || ext.length ? (ext.length ? "no" : "yes") : "",
  });
  const assets = {
    "Business Portfolio": { name: bizName, id: biz.id || "", owner: bizName, control: "yes" },
    "Facebook Page": row(pagesOwned, pagesClient),
    "Instagram account": row(igOwned.map((i) => ({ ...i, name: i.username ? "@" + i.username : i.name })), igClient.map((i) => ({ ...i, name: i.username ? "@" + i.username : i.name }))),
    "Ad account(s)": row(adsOwned, adsClient),
    "WhatsApp account": row(wabas, wabasClient),
    "WhatsApp number(s)": { name: names(numbers, (n) => n.display_phone_number), id: ids(numbers), owner: wabas.length ? bizName : "", control: numbers.length ? "yes" : "" },
    "Pixel / dataset": row(pixels, []),
    "Verified domain": { name: names(domains, (d) => d.domain_name), id: ids(domains), owner: domains.length ? bizName : "", control: domains.length ? "yes" : "" },
    "Product catalog": row(catalogs, []),
  };

  // B: access and ownership
  const external = [["Pages", pagesClient], ["Instagram", igClient], ["Ad accounts", adsClient], ["WhatsApp", wabasClient]].filter(([, a]) => a.length);
  if (known("client_pages", "client_ad_accounts")) {
    if (external.length) {
      sug("B3", "fix", "Owned by another portfolio: " + external.map(([k, a]) => `${k} (${a.map((x) => x.name || x.id).join(", ")})`).join("; ") + ".");
      sug("B1", null, "Client has access only through another portfolio for: " + external.map(([k]) => k).join(", ") + ". Confirm whether full control exists, otherwise go to Section F.");
    } else if (pagesOwned.length || adsOwned.length) sug("B3", "ok", "All scanned assets are owned by " + bizName + ".");
  }
  if (known("business_users")) {
    const admins = users.filter((u) => String(u.role).toUpperCase() === "ADMIN");
    sug("B2", admins.length >= 2 ? "ok" : "fix", `${admins.length} admin(s): ${names(admins, (u) => u.name || u.email) || "none visible"}.`);
    sug("B4", null, `People with access (${users.length}), check each is current: ` + users.map((u) => `${u.name || u.email} (${u.role})`).join(", "));
  }
  if (known("agencies")) sug("B5", null, partners.length ? "Partner portfolios: " + names(partners) + ". Check none holds admin access." : "No partner portfolios.");
  if (known("owned_instagram_accounts", "owned_pages")) {
    const linked = pagesOwned.filter((p) => p.instagram_business_account || p.connected_instagram_account);
    if (igOwned.length && linked.length) sug("B6", "ok", `${igOwned.length} Instagram account(s) in the portfolio, ${linked.length} linked to a Page.`);
    else if (pagesOwned.length) sug("B6", null, igOwned.length ? "Instagram is in the portfolio but no Page links to it." : "No Instagram account in the portfolio.");
  }
  if (biz.primary_page) sug("B7", null, "Primary Page: " + (biz.primary_page.name || biz.primary_page.id) + ". Contact email is not exposed by the API, check Business Info.");

  // C: security
  if (biz.two_factor_type) {
    const t = biz.two_factor_type;
    sug("C2", t === "none" ? "fix" : "ok", "Portfolio 2FA requirement: " + t + ".");
  }
  if (known("system_users")) sug("C5", null, systemUsers.length ? `${systemUsers.length} system user(s): ${names(systemUsers)}. Remove any not recognised.` : "No system users.");

  // D: verification
  if (biz.verification_status) sug("D1", biz.verification_status === "verified" ? "ok" : "fix", "Verification status: " + biz.verification_status + ".");
  if (known("owned_domains")) sug("D2", domains.length ? "ok" : "fix", domains.length ? "Domains: " + names(domains, (d) => d.domain_name) : "No domain in the portfolio.");

  // E: health
  const bad = adsOwned.concat(adsClient).filter((a) => a.account_status !== undefined && a.account_status !== 1);
  if (adsOwned.length || adsClient.length) {
    sug("E3", bad.length ? "fix" : "ok", bad.length
      ? bad.map((a) => `${a.name || a.id}: ${AD_STATUS[a.account_status] || a.account_status}${a.disable_reason ? " (disable reason " + a.disable_reason + ")" : ""}`).join("; ")
      : "All ad accounts active.");
    const noFund = adsOwned.concat(adsClient).filter((a) => a.account_status === 1 && !(a.funding_source_details && a.funding_source_details.id));
    sug("E5", noFund.length ? "fix" : null, noFund.length ? "No payment method on: " + names(noFund) + "." : "Payment methods: " + names(adsOwned.concat(adsClient), (a) => a.funding_source_details && a.funding_source_details.display_string) + ". Confirm each belongs to the client.");
  }
  if (known("owned_whatsapp_business_accounts")) {
    if (!wabas.length && !wabasClient.length) { ["E6", "E7", "E8"].forEach((id) => sug(id, "na", "No WhatsApp account in the portfolio.")); }
    else if (numbers.length) {
      const nb = numbers.filter((n) => !(String(n.name_status).toUpperCase() === "APPROVED" && String(n.status).toUpperCase() === "CONNECTED"));
      sug("E6", nb.length ? "fix" : "ok", nb.length ? nb.map((n) => `${n.display_phone_number}: name ${n.name_status}, status ${n.status}`).join("; ") : "Display name approved and number connected.");
      const q = numbers.map((n) => ({ n, r: String(n.quality_rating || "NA").toUpperCase() }));
      const worst = q.some((x) => x.r === "RED") ? "fix" : q.some((x) => x.r === "YELLOW") ? "fix" : q.every((x) => x.r === "GREEN") ? "ok" : null;
      sug("E7", worst, q.map((x) => `${x.n.display_phone_number}: ${x.r}, tier ${x.n.messaging_limit_tier || "unknown"}`).join("; "));
    }
  }
  if (known("owned_pixels") && pixels.length) {
    const stale = pixels.filter((p) => !p.last_fired_time || now - Date.parse(p.last_fired_time) > 7 * DAY);
    sug("E9", stale.length ? "fix" : "ok", stale.length ? "No events in 7 days: " + names(stale) : "All pixels fired within 7 days.");
  }
  if (known("owned_product_catalogs")) {
    if (!catalogs.length) sug("E10", "na", "No catalog in the portfolio.");
    else sug("E10", null, "Catalogs: " + names(catalogs, (c) => `${c.name} (${c.product_count ?? "?"} items)`) + ". Rejected items are not read by this scan, check Commerce Manager.");
  }

  const notScanned = [
    "Two-factor on each admin profile, suspicious logins, restricted personal profiles and the portfolio contact email are not available through the API. Check them with the client (C1, C3, C4, C6, B7, E4).",
    "Page and Instagram restrictions (E1, E2) and Page details (D4) need a manual look.",
  ];
  return { business: { id: biz.id, name: bizName }, assets, suggestions: s, errors: raw.errors || {}, notScanned, scannedAt: new Date(now).toISOString() };
}
