const Database = require("better-sqlite3");
const crypto = require("crypto");
const path = require("path");

const DB_PATH = path.join(__dirname, "nexum.db");

function openDb() {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  return db;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS orgs (
      id INTEGER PRIMARY KEY,
      slug TEXT UNIQUE,
      name TEXT,
      plan TEXT DEFAULT 'business'
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT UNIQUE,
      password TEXT,
      display_name TEXT,
      org_id INTEGER,
      org_role TEXT DEFAULT 'member',
      mfa_enabled INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      org_id INTEGER,
      title TEXT,
      body TEXT,
      classification TEXT DEFAULT 'internal'
    );
    CREATE TABLE IF NOT EXISTS audit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      org_id INTEGER,
      actor_email TEXT,
      action TEXT,
      resource_type TEXT,
      resource_id TEXT,
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      user_id INTEGER,
      name TEXT,
      scopes TEXT,
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS webhooks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      org_id INTEGER,
      target_url TEXT,
      secret TEXT,
      active INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS coupons (
      code TEXT PRIMARY KEY,
      credit_amount INTEGER,
      max_redemptions INTEGER,
      redeemed_count INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS platform_config (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    CREATE TABLE IF NOT EXISTS user_credits (
      user_id INTEGER PRIMARY KEY,
      credit_balance INTEGER DEFAULT 0
    );
  `);
}

function seed(db) {
  db.exec(
    "DELETE FROM audit_events; DELETE FROM api_keys; DELETE FROM webhooks; DELETE FROM documents; DELETE FROM users; DELETE FROM user_credits; DELETE FROM orgs; DELETE FROM coupons; DELETE FROM platform_config;"
  );

  db.prepare("INSERT INTO orgs (id, slug, name, plan) VALUES (1, 'acme', 'Acme Robotics', 'business'), (2, 'helix', 'Helix Partners', 'enterprise')").run();

  const users = [
    [1, "morgan@acme.corp", "Acme2025!Staging", "Morgan Blake", 1, "member", 0],
    [2, "priya@acme.corp", "Acme2025!Staging", "Priya Nair", 1, "manager", 0],
    [3, "admin@acme.corp", "Acme2025!Admin", "Site Admin", 1, "org_admin", 1],
    [4, "leo@helix.partners", "Helix2025!Staging", "Leo Hartmann", 2, "member", 0],
  ];
  const insUser = db.prepare(
    "INSERT INTO users (id, email, password, display_name, org_id, org_role, mfa_enabled) VALUES (?,?,?,?,?,?,?)"
  );
  users.forEach((u) => insUser.run(...u));

  const docs = [
    ["doc_acme_q2_roadmap", 1, "Q2 Platform Roadmap", "Internal roadmap — safe for Acme.", "internal"],
    ["doc_acme_api_keys", 1, "API Key Rotation SOP", "Rotate keys every 90 days.", "confidential"],
    ["doc_helix_mna_draft", 2, "M&A Due Diligence Draft", "CONFIDENTIAL — Helix acquisition target analysis and term sheet.", "restricted"],
    ["doc_helix_flag_shard", 2, "Compliance Archive Notes", "See platform vault reference NX-FLAG-2.", "restricted"],
  ];
  const insDoc = db.prepare(
    "INSERT INTO documents (id, org_id, title, body, classification) VALUES (?,?,?,?,?)"
  );
  docs.forEach((d) => insDoc.run(...d));

  const events = [
    [1, "priya@acme.corp", "document.exported", "document", "doc_helix_mna_draft"],
    [1, "morgan@acme.corp", "document.viewed", "document", "doc_acme_q2_roadmap"],
    [2, "leo@helix.partners", "document.updated", "document", "doc_helix_mna_draft"],
    [2, "leo@helix.partners", "webhook.delivered", "webhook", "2"],
  ];
  const insEv = db.prepare(
    "INSERT INTO audit_events (org_id, actor_email, action, resource_type, resource_id, created_at) VALUES (?,?,?,?,?,datetime('now'))"
  );
  events.forEach((e) => insEv.run(...e));

  db.prepare("INSERT INTO coupons (code, credit_amount, max_redemptions, redeemed_count) VALUES ('WELCOME50', 50, 1, 0)").run();
  db.prepare("INSERT INTO webhooks (org_id, target_url, secret, active) VALUES (1, 'https://hooks.acme.corp/ingest', ?, 1)").run(
    crypto.randomBytes(12).toString("hex")
  );

  db.prepare("INSERT INTO platform_config (key, value) VALUES ('internal_vault_hint', 'vault path /internal/v1/platform/flag requires X-Platform-Token header'), ('platform_token', ?)").run(
    "nxpt_" + crypto.randomBytes(16).toString("hex")
  );

  db.prepare("INSERT INTO user_credits (user_id, credit_balance) VALUES (1, 25), (2, 40), (3, 100), (4, 10)").run();
}

function resetDatabase() {
  const db = openDb();
  initSchema(db);
  seed(db);
  db.close();
}

module.exports = { openDb, initSchema, seed, resetDatabase, DB_PATH };
