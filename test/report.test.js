import test from "node:test";
import assert from "node:assert/strict";
import { buildReport } from "../server/report.js";

const now = Date.parse("2026-12-03T00:00:00Z");
const raw = {
  business: { id: "1", name: "Acme", verification_status: "not_verified", two_factor_type: "none" },
  owned_pages: [{ id: "p1", name: "Acme Page", instagram_business_account: { id: "i1" } }],
  client_pages: [{ id: "p2", name: "Old Agency Page" }],
  owned_instagram_accounts: [{ id: "i1", username: "acme" }],
  owned_ad_accounts: [{ id: "a1", name: "Main", account_status: 2, disable_reason: 1 }],
  client_ad_accounts: [], client_instagram_accounts: [],
  owned_whatsapp_business_accounts: [{ id: "w1", name: "WA" }],
  phone_numbers: [{ id: "n1", display_phone_number: "+961 1 000", name_status: "APPROVED", status: "CONNECTED", quality_rating: "YELLOW", messaging_limit_tier: "TIER_1K" }],
  owned_pixels: [{ id: "px", name: "Pixel", last_fired_time: "2026-11-01T00:00:00Z" }],
  owned_domains: [], owned_product_catalogs: [],
  business_users: [{ name: "Sam", role: "ADMIN" }, { name: "Lee", role: "EMPLOYEE" }],
  system_users: [], agencies: [], errors: {},
};
test("maps assets and suggestions", () => {
  const r = buildReport(raw, now), s = r.suggestions;
  assert.equal(r.assets["Facebook Page"].control, "no");
  assert.equal(s.B3.result, "fix");
  assert.equal(s.B2.result, "fix");
  assert.equal(s.C2.result, "fix");
  assert.equal(s.D1.result, "fix");
  assert.equal(s.D2.result, "fix");
  assert.equal(s.E3.result, "fix");
  assert.equal(s.E6.result, "ok");
  assert.equal(s.E7.result, "fix");
  assert.equal(s.E9.result, "fix");
  assert.equal(s.E10.result, "na");
});
test("failed edges leave checks unmarked", () => {
  const r = buildReport({ ...raw, owned_domains: undefined, errors: { owned_domains: "denied" } }, now);
  assert.equal(r.suggestions.D2, undefined);
});
test("no WhatsApp marks E6-E8 N/A", () => {
  const r = buildReport({ ...raw, owned_whatsapp_business_accounts: [], phone_numbers: [] }, now);
  assert.equal(r.suggestions.E8.result, "na");
});
