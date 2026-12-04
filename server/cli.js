// Create or reset a user from the server shell. The password comes from the PASSWORD environment variable.
//   PASSWORD=... node server/cli.js add-user you@company.com "Your Name" admin
//   PASSWORD=... node server/cli.js set-password you@company.com
import { openDb } from "./db.js";
import { hashPassword, passwordProblem } from "./auth.js";
const [cmd, email, name, role] = process.argv.slice(2);
const dbPath = process.env.DB_PATH || (process.env.STATE_DIRECTORY ? process.env.STATE_DIRECTORY + "/data.db" : "./data/data.db");
const pw = process.env.PASSWORD, db = openDb(dbPath);
const fail = (m) => { console.error(m); process.exit(1); };
if (!email || !pw) fail("Usage: PASSWORD=... node server/cli.js add-user <email> <name> <admin|member>  |  set-password <email>");
const prob = passwordProblem(pw); if (prob) fail(prob);
const hash = await hashPassword(pw), e = email.toLowerCase();
if (cmd === "add-user") {
  if (!name) fail("Give a name.");
  try { db.prepare("INSERT INTO users (email,name,role,pw_hash,created_at) VALUES (?,?,?,?,?)").run(e, name, role === "member" ? "member" : "admin", hash, new Date().toISOString()); console.log("User created:", e); }
  catch (x) { fail("Could not create the user (does the email already exist?)."); }
} else if (cmd === "set-password") {
  const r = db.prepare("UPDATE users SET pw_hash = ?, active = 1 WHERE email = ?").run(hash, e);
  if (!r.changes) fail("No user with that email."); db.prepare("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ?)").run(e); console.log("Password updated:", e);
} else fail("Unknown command.");
