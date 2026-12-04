import crypto from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(crypto.scrypt);
const N = 16384;

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(pw, salt, 64, { N, r: 8, p: 1 });
  return `scrypt$${N}$${salt.toString("base64")}$${h.toString("base64")}`;
}
export async function verifyPassword(pw, stored) {
  const [alg, n, salt, hash] = String(stored).split("$");
  if (alg !== "scrypt") return false;
  const h = await scrypt(pw, Buffer.from(salt, "base64"), 64, { N: Number(n), r: 8, p: 1 });
  const want = Buffer.from(hash, "base64");
  return want.length === h.length && crypto.timingSafeEqual(want, h);
}
export const DUMMY_HASH = await hashPassword("not-a-real-password");
export const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
export const newToken = () => crypto.randomBytes(32).toString("hex");
export function passwordProblem(pw) {
  if (typeof pw !== "string" || pw.length < 10) return "Use at least 10 characters.";
  if (pw.length > 200) return "That password is too long.";
  return null;
}
