// SQLite storage (built into Node 22, no packages). One file, easy to back up.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export function openDb(file) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin','member')), pw_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, last_login TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, contact_name TEXT NOT NULL DEFAULT '', contact_role TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '',
      review_date TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0,
      data TEXT NOT NULL DEFAULT '{}', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS activity (
      id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id), at TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS activity_client ON activity(client_id, id DESC);
    CREATE TABLE IF NOT EXISTS files (
      id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE, doc TEXT NOT NULL, name TEXT NOT NULL,
      mime TEXT NOT NULL, size INTEGER NOT NULL, stored TEXT NOT NULL, user_id INTEGER REFERENCES users(id), at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS files_client ON files(client_id);
    CREATE TABLE IF NOT EXISTS holdings (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, contact_name TEXT NOT NULL DEFAULT '', contact_role TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
  `);
  const addCol = (table, col, def) => { if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); };
  addCol("files", "by_client", "INTEGER NOT NULL DEFAULT 0");
  addCol("clients", "procedures", "TEXT");
  addCol("clients", "assigned_to", "INTEGER");
  addCol("clients", "holding_id", "INTEGER");
  addCol("clients", "whatsapp_number", "TEXT NOT NULL DEFAULT ''");
  addCol("clients", "share_token", "TEXT"); addCol("clients", "share_expires", "TEXT"); addCol("clients", "share_tracks", "TEXT"); addCol("clients", "share_seen", "TEXT");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS clients_share ON clients(share_token) WHERE share_token IS NOT NULL");
  // Existing clients get the procedures they already use (inferred once from their data).
  for (const r of db.prepare("SELECT id, data FROM clients WHERE procedures IS NULL").all()) {
    let x = {}; try { x = JSON.parse(r.data || "{}"); } catch {}
    const used = (s) => s && (Object.values(s.steps || {}).some((v) => v && v !== "todo") || (s.status && s.status !== "none" && s.status !== "not_started"));
    const p = [used(x.access) && "access", used(x.verify) && "verify", x.health && Object.values(x.health.answers || {}).some(Boolean) && "health"].filter(Boolean);
    if (p.length) db.prepare("UPDATE clients SET procedures = ? WHERE id = ?").run(JSON.stringify(p), r.id);
  }
  return db;
}
