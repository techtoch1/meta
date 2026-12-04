// Read-only Graph API client. Every call is a GET. Failures are collected, never thrown into the scan.
import crypto from "node:crypto";

export const VERSION = process.env.META_GRAPH_VERSION || "v21.0";
const BASE = `https://graph.facebook.com/${VERSION}`;

export const SCOPES = [
  "business_management", "ads_read", "pages_show_list", "pages_read_engagement",
  "instagram_basic", "whatsapp_business_management", "catalog_management",
];

function proof(token) {
  return crypto.createHmac("sha256", process.env.META_APP_SECRET || "").update(token).digest("hex");
}

export async function get(path, token, params = {}) {
  const q = new URLSearchParams({ ...params, access_token: token, appsecret_proof: proof(token) });
  const res = await fetch(`${BASE}/${path}?${q}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    const e = new Error(body.error?.message || `HTTP ${res.status}`);
    e.code = body.error?.code;
    throw e;
  }
  return body;
}

export async function getAll(path, token, fields, max = 5) {
  let out = [], body = await get(path, token, { fields, limit: 100 });
  out = out.concat(body.data || []);
  for (let i = 1; i < max && body.paging?.next; i++) {
    const res = await fetch(body.paging.next); // next URL already carries the token
    body = await res.json();
    if (body.error) break;
    out = out.concat(body.data || []);
  }
  return out;
}

export function loginUrl(redirect, state) {
  const q = new URLSearchParams({ client_id: process.env.META_APP_ID, redirect_uri: redirect, state, response_type: "code" });
  if (process.env.META_CONFIG_ID) { // Facebook Login for Business: permissions live in the saved configuration
    q.set("config_id", process.env.META_CONFIG_ID);
    q.set("override_default_response_type", "true");
  } else q.set("scope", SCOPES.join(","));
  return `https://www.facebook.com/${VERSION}/dialog/oauth?${q}`;
}

export async function exchangeCode(code, redirect) {
  const q = new URLSearchParams({
    client_id: process.env.META_APP_ID, client_secret: process.env.META_APP_SECRET, redirect_uri: redirect, code,
  });
  const res = await fetch(`${BASE}/oauth/access_token?${q}`);
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(body.error?.message || "Token exchange failed");
  return body.access_token;
}

export const listBusinesses = (token) => getAll("me/businesses", token, "id,name,verification_status", 2);

const BIZ_FIELDS = "id,name,verification_status,two_factor_type,primary_page{id,name}";
const EDGES = {
  owned_pages: "id,name,instagram_business_account{id,username},connected_instagram_account{id,username}",
  client_pages: "id,name",
  owned_instagram_accounts: "id,username",
  client_instagram_accounts: "id,username",
  owned_ad_accounts: "id,name,account_status,disable_reason,funding_source_details",
  client_ad_accounts: "id,name,account_status,disable_reason,funding_source_details",
  owned_whatsapp_business_accounts: "id,name,account_review_status",
  client_whatsapp_business_accounts: "id,name",
  owned_pixels: "id,name,last_fired_time",
  owned_domains: "id,domain_name",
  owned_product_catalogs: "id,name,product_count",
  business_users: "id,name,email,role",
  system_users: "id,name,role",
  agencies: "id,name",
};

export async function scan(token, businessId) {
  const raw = { errors: {} };
  const attempt = async (key, fn) => { try { return await fn(); } catch (e) { raw.errors[key] = e.message; return undefined; } };
  raw.business = await attempt("business", () => get(businessId, token, { fields: BIZ_FIELDS }));
  if (!raw.business) throw new Error(raw.errors.business);
  await Promise.all(Object.entries(EDGES).map(async ([edge, fields]) => {
    raw[edge] = await attempt(edge, () => getAll(`${businessId}/${edge}`, token, fields));
  }));
  // WhatsApp numbers hang off each WABA.
  const numbers = [];
  await Promise.all((raw.owned_whatsapp_business_accounts || []).map(async (w) => {
    const r = await attempt("phone_numbers", () => getAll(`${w.id}/phone_numbers`, token, "id,display_phone_number,verified_name,name_status,status,quality_rating,messaging_limit_tier"));
    if (r) numbers.push(...r);
  }));
  raw.phone_numbers = numbers;
  return raw;
}
