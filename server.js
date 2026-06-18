const express = require("express");
const cookieParser = require("cookie-parser");
const crypto = require("crypto");
const path = require("path");
const http = require("http");
const https = require("https");
const { URL } = require("url");
const { openDb, initSchema, seed, resetDatabase } = require("./db");

const PORT = process.env.PORT || 6100;
const FLAG = process.env.NEXUM_FLAG || "NEXUM{platform_vault_chain_complete}";

if (process.argv.includes("--reset-db")) {
  resetDatabase();
  console.log("Database reset.");
  process.exit(0);
}

const db = openDb();
initSchema(db);
if (!db.prepare("SELECT COUNT(*) AS c FROM users").get().c) seed(db);

const app = express();
app.set("trust proxy", true);
app.use(cookieParser());
app.use(express.json({ limit: "256kb" }));
app.use(express.urlencoded({ extended: true }));
app.use("/assets", express.static(path.join(__dirname, "public")));

const sessions = new Map();
const inviteTokens = new Map([
  ["nx_inv_7f3ac2e91b4d", { orgId: 1, email: "contractor@external.io", role: "member" }],
]);

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sessionUser(req) {
  const sid = req.cookies.nxsession;
  if (!sid) return null;
  const email = sessions.get(sid);
  if (!email) return null;
  return db.prepare("SELECT u.*, o.slug AS org_slug, o.name AS org_name FROM users u JOIN orgs o ON o.id = u.org_id WHERE u.email = ?").get(email);
}

function setSession(res, email) {
  const token = crypto.randomBytes(24).toString("hex");
  sessions.set(token, email);
  res.cookie("nxsession", token, { httpOnly: true, sameSite: "lax", path: "/" });
}

function requireAuth(req, res, next) {
  const user = sessionUser(req);
  if (!user) return res.status(401).json({ error: "unauthorized", message: "Authentication required" });
  req.user = user;
  next();
}

function requirePageAuth(req, res, next) {
  req.user = sessionUser(req);
  if (!req.user) return res.redirect("/login");
  next();
}

function isLoopback(ip) {
  if (!ip) return false;
  const n = String(ip).trim();
  return n === "127.0.0.1" || n === "::1" || n === "::ffff:127.0.0.1" || n.startsWith("127.");
}

function internalGate(req) {
  const fwd = req.headers["x-forwarded-for"];
  const client = fwd ? String(fwd).split(",")[0].trim() : req.ip;
  return isLoopback(client);
}

function shell(title, body, user, active) {
  const nav = (href, label, key) =>
    `<a href="${href}" class="${active === key ? "active" : ""}">${label}</a>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)} · Nexum</title>
  <link rel="stylesheet" href="/assets/styles.css">
</head>
<body>
  <header class="topnav">
    <a class="brand" href="/console">Nexum</a>
    <span class="muted" style="font-size:0.8rem">${esc(user.org_name)} · staging-eu1</span>
    <form method="POST" action="/logout" style="margin:0"><button class="btn btn-sm btn-outline">Sign out</button></form>
  </header>
  <div class="shell">
    <aside class="side">
      ${nav("/console", "Overview", "console")}
      ${nav("/console/documents", "Documents", "documents")}
      ${nav("/console/search", "Search", "search")}
      ${nav("/console/audit", "Audit log", "audit")}
      ${nav("/console/developers", "Developers", "developers")}
      ${nav("/console/billing", "Billing", "billing")}
      ${nav("/console/account", "Account", "account")}
    </aside>
    <main class="main">${body}</main>
  </div>
  <div id="toast" class="toast"></div>
  <script src="/assets/app.js"></script>
</body>
</html>`;
}

function marketing(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)} · Nexum</title>
  <link rel="stylesheet" href="/assets/styles.css">
</head>
<body>
  <header class="topnav">
    <a class="brand" href="/">Nexum</a>
    <nav>
      <a href="/product">Product</a>
      <a href="/security">Security</a>
      <a href="/login">Sign in</a>
      <a href="/login" class="btn btn-sm">Console</a>
    </nav>
  </header>
  ${body}
  <footer style="text-align:center;padding:2rem;color:var(--muted);font-size:0.8rem;border-top:1px solid var(--border)">
    © 2025 Nexum Systems · SOC2 Type II · <a href="/.well-known/security.txt">security.txt</a>
  </footer>
</body>
</html>`;
}

app.get("/", (req, res) => {
  res.send(
    marketing(
      "Home",
      `<section class="hero"><h1>Collaboration with enterprise controls</h1>
      <p>Documents, audit trails, webhooks, and billing — unified for distributed teams.</p>
      <a href="/login" class="btn">Open console</a></section>`
    )
  );
});

app.get("/product", (req, res) => res.send(marketing("Product", `<section class="hero"><h1>Built for regulated teams</h1><p>Workspace isolation, export controls, and API access.</p></section>`)));
app.get("/security", (req, res) =>
  res.send(
    marketing(
      "Security",
      "<section class=\"hero\"><h1>Security program</h1><p>Report issues via security.txt. Staging is out of bug bounty scope.</p></section>"
    )
  )
);

app.get("/.well-known/security.txt", (req, res) => {
  res.type("text/plain").send(`Contact: security@nexum.corp
Policy: https://nexum.corp/security
Preferred-Languages: en
Note: API v2 documented at /developers/v2/spec.json (partial)
`);
});

app.get("/developers/v2/spec.json", (req, res) => {
  res.json({
    version: "2.0.0",
    base: "/api/v2",
    notes: "Full schema available to enterprise customers.",
    endpoints: [
      { method: "GET", path: "/search", params: ["q"] },
      { method: "GET", path: "/documents/:id" },
      { method: "PATCH", path: "/account" },
      { method: "POST", path: "/webhooks/test", body: ["targetUrl"] },
      { method: "POST", path: "/invites/redeem", body: ["token"] },
      { method: "POST", path: "/billing/redeem", body: ["code"] },
    ],
  });
});

app.get("/login", (req, res) => {
  if (sessionUser(req)) return res.redirect("/console");
  const err = req.query.e ? `<div class="alert alert-err">Invalid credentials</div>` : "";
  res.send(
    marketing(
      "Sign in",
      `<section class="auth"><div class="auth-box"><h1 style="margin-bottom:0.25rem">Console sign in</h1>
      <p class="muted" style="margin-bottom:1rem">EU staging tenant</p>${err}
      <form method="POST" action="/login">
        <div class="field"><label>Email</label><input type="email" name="email" required autocomplete="username"></div>
        <div class="field"><label>Password</label><input type="password" name="password" required autocomplete="current-password"></div>
        <button type="submit" class="btn" style="width:100%;margin-top:0.5rem">Continue</button>
      </form>
      <p class="muted" style="margin-top:1rem;font-size:0.8rem">Staging credentials issued by your customer success manager.</p>
      </div></section>`
    )
  );
});

app.post("/login", (req, res) => {
  const email = String(req.body.email || "").toLowerCase();
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || user.password !== req.body.password) return res.redirect("/login?e=1");
  setSession(res, email);
  res.redirect("/console");
});

app.post("/logout", (req, res) => {
  const sid = req.cookies.nxsession;
  if (sid) sessions.delete(sid);
  res.clearCookie("nxsession");
  res.redirect("/");
});

app.get("/join", (req, res) => {
  const token = req.query.token || "";
  const inv = inviteTokens.get(token);
  if (!inv) return res.status(400).send("Invalid or expired invitation.");
  res.send(
    marketing(
      "Join workspace",
      `<section class="auth"><div class="auth-box"><h1>Accept invitation</h1>
      <p class="muted">You were invited as <strong>${esc(inv.email)}</strong></p>
      <form method="POST" action="/join">
        <input type="hidden" name="token" value="${esc(token)}">
        <div class="field"><label>Choose password</label><input type="password" name="password" required minlength="8"></div>
        <button type="submit" class="btn" style="width:100%">Join organization</button>
      </form></div></section>`
    )
  );
});

app.post("/join", (req, res) => {
  const token = req.body.token;
  const inv = inviteTokens.get(token);
  if (!inv) return res.status(400).send("Invalid invitation");
  const email = inv.email.toLowerCase();
  if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
    return res.status(409).send("Account already exists");
  }
  const role = req.body.role || inv.role;
  db.prepare(
    "INSERT INTO users (email, password, display_name, org_id, org_role, mfa_enabled) VALUES (?,?,?,?,?,0)"
  ).run(email, req.body.password, email.split("@")[0], inv.orgId, role);
  inviteTokens.delete(token);
  setSession(res, email);
  res.redirect("/console");
});

app.get("/console", requirePageAuth, (req, res) => {
  const u = req.user;
  const docs = db.prepare("SELECT COUNT(*) AS c FROM documents WHERE org_id = ?").get(u.org_id).c;
  res.send(
    shell(
      "Overview",
      `<h1>Overview</h1><p class="muted">Workspace <strong>${esc(u.org_slug)}</strong> · role ${esc(u.org_role)}</p>
      <div class="card"><p>Documents in workspace: <strong>${docs}</strong></p>
      <p class="muted" style="margin-top:0.5rem">Use Search for cross-workspace discovery (index may lag).</p></div>`,
      u,
      "console"
    )
  );
});

app.get("/console/documents", requirePageAuth, (req, res) => {
  const rows = db
    .prepare("SELECT id, title, classification FROM documents WHERE org_id = ? ORDER BY title")
    .all(req.user.org_id);
  const list =
    rows.length === 0
      ? "<p class='muted'>No documents.</p>"
      : `<table class="table"><thead><tr><th>Title</th><th>Class</th><th></th></tr></thead><tbody>${rows
          .map(
            (r) =>
              `<tr><td>${esc(r.title)}</td><td><span class="badge ${r.classification === "restricted" ? "badge-restricted" : ""}">${esc(r.classification)}</span></td>
              <td><a href="#" onclick="fetch('/api/v2/documents/${esc(r.id)}').then(r=>r.json()).then(d=>alert(d.document?.body||d.message));return false">Open</a></td></tr>`
          )
          .join("")}</tbody></table>`;
  res.send(shell("Documents", `<h1>Documents</h1><p class="muted">Your organization library</p><div class="card">${list}</div>`, req.user, "documents"));
});

app.get("/console/search", requirePageAuth, (req, res) => {
  res.send(
    shell(
      "Search",
      `<h1>Search</h1><p class="muted">Full-text index (staging)</p>
      <div class="card"><form id="search-form"><div class="field"><label>Query</label><input name="q" placeholder="roadmap, compliance…" required></div>
      <button type="submit" class="btn">Search</button></form><div id="search-results" style="margin-top:1rem"></div></div>`,
      req.user,
      "search"
    )
  );
});

app.get("/console/audit", requirePageAuth, (req, res) => {
  res.send(
    shell(
      "Audit log",
      `<h1>Audit log</h1><p class="muted">Last 50 events for your org</p><div class="card" id="audit">Loading…</div>
      <script>fetch('/api/v2/audit').then(r=>r.json()).then(d=>{
        const el=document.getElementById('audit');
        el.innerHTML='<table class="table"><thead><tr><th>Actor</th><th>Action</th><th>Resource</th><th>ID</th></tr></thead><tbody>'+
        d.events.map(e=>'<tr><td>'+e.actor_email+'</td><td>'+e.action+'</td><td>'+e.resource_type+'</td><td><code>'+e.resource_id+'</code></td></tr>').join('')+
        '</tbody></table>';});</script>`,
      req.user,
      "audit"
    )
  );
});

app.get("/console/developers", requirePageAuth, (req, res) => {
  res.send(
    shell(
      "Developers",
      `<h1>Developers</h1><p class="muted">API keys and webhook testing</p>
      <div class="card"><h2 style="font-size:1rem;margin-bottom:0.75rem">Webhook test</h2>
      <p class="muted" style="margin-bottom:0.75rem">Validate your endpoint receives signed delivery payloads.</p>
      <div class="field"><label>Target URL</label><input id="webhook-url" type="url" placeholder="https://your-server/callback"></div>
      <button type="button" class="btn" id="webhook-test">Send test event</button></div>
      <div class="card"><h2 style="font-size:1rem">API keys</h2><p class="muted">Create keys via <code>POST /api/v2/keys</code> (scope: read, write, admin)</p></div>`,
      req.user,
      "developers"
    )
  );
});

app.get("/console/billing", requirePageAuth, (req, res) => {
  const credits = db.prepare("SELECT credit_balance FROM user_credits WHERE user_id = ?").get(req.user.id);
  const bal = credits?.credit_balance ?? 0;
  res.send(
    shell(
      "Billing",
      `<h1>Billing</h1><p class="muted">Credits: <strong>${bal}</strong></p>
      <div class="card"><div class="field"><label>Coupon code</label><input id="coupon-code" placeholder="WELCOME50"></div>
      <button type="button" class="btn" id="redeem-coupon">Redeem</button></div>`,
      req.user,
      "billing"
    )
  );
});

app.get("/console/account", requirePageAuth, (req, res) => {
  const u = req.user;
  res.send(
    shell(
      "Account",
      `<h1>Account</h1><p class="muted">${esc(u.email)}</p>
      <div class="card"><form id="account-form">
        <div class="field"><label>Display name</label><input name="displayName" value="${esc(u.display_name)}"></div>
        <div class="field"><label>Locale</label><select name="locale"><option value="en">English</option><option value="de">Deutsch</option></select></div>
        <label style="display:flex;gap:0.5rem;align-items:center;font-size:0.875rem"><input type="checkbox" name="compactMode"> Compact UI</label>
        <div style="margin-top:1rem"><button type="submit" class="btn">Save</button></div>
      </form></div>`,
      u,
      "account"
    )
  );
});

app.get("/api/v2/search", requireAuth, (req, res) => {
  const q = req.query.q || "";
  if (!q || String(q).length > 120) {
    return res.status(400).json({ message: "Invalid query" });
  }
  try {
    const sql = `SELECT id, title, classification, org_id FROM documents WHERE title LIKE '%${q}%' OR body LIKE '%${q}%' LIMIT 40`;
    const results = db.prepare(sql).all();
    res.json({ results });
  } catch (e) {
    res.status(500).json({ message: e.message, error: "search_failed" });
  }
});

app.get("/api/v2/documents/:id", requireAuth, (req, res) => {
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(req.params.id);
  if (!doc) return res.status(404).json({ message: "Document not found" });
  res.json({ document: doc });
});

app.get("/api/v2/audit", requireAuth, (req, res) => {
  const events = db
    .prepare(
      "SELECT actor_email, action, resource_type, resource_id, created_at FROM audit_events WHERE org_id = ? ORDER BY id DESC LIMIT 50"
    )
    .all(req.user.org_id);
  res.json({ events });
});

app.patch("/api/v2/account", requireAuth, (req, res) => {
  const body = { ...req.body };
  if (body.displayName !== undefined) {
    body.display_name = body.displayName;
    delete body.displayName;
  }
  delete body.preferences;
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
  if (body.display_name !== undefined) user.display_name = body.display_name;
  if (body.org_role !== undefined) user.org_role = body.org_role;
  if (body.org_id !== undefined) user.org_id = body.org_id;
  if (body.mfa_enabled !== undefined) user.mfa_enabled = body.mfa_enabled ? 1 : 0;
  db.prepare("UPDATE users SET display_name = ?, org_role = ?, org_id = ?, mfa_enabled = ? WHERE id = ?").run(
    user.display_name,
    user.org_role,
    user.org_id,
    user.mfa_enabled,
    user.id
  );
  res.json({ ok: true, org_role: user.org_role, org_id: user.org_id });
});

function blockedSsrfUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return true;
  }
  if (!["http:", "https:"].includes(u.protocol)) return true;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0") return true;
  if (host.startsWith("127.")) return true;
  if (host === "::1") return true;
  return false;
}

function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith("https") ? https : http;
    const req = lib.get(url, { timeout: 5000 }, (resp) => {
      const chunks = [];
      resp.on("data", (c) => chunks.push(c));
      resp.on("end", () => resolve({ status: resp.statusCode, headers: resp.headers, body: Buffer.concat(chunks).toString("utf8").slice(0, 4000) }));
    });
    req.on("error", reject);
  });
}

app.post("/api/v2/webhooks/test", requireAuth, (req, res) => {
  const targetUrl = String(req.body.targetUrl || "");
  if (!targetUrl || blockedSsrfUrl(targetUrl)) {
    return res.status(400).json({ message: "URL not allowed (blocked host)" });
  }
  fetchUrl(targetUrl)
    .then((r) => {
      res.json({
        message: "Delivery simulated",
        status: r.status,
        detail: r.body.slice(0, 800),
      });
    })
    .catch((e) => res.status(502).json({ message: e.message }));
});

app.post("/api/v2/keys", requireAuth, (req, res) => {
  const scopes = req.body.scopes || "read";
  const id = "nxk_" + crypto.randomBytes(8).toString("hex");
  db.prepare("INSERT INTO api_keys (id, user_id, name, scopes, created_at) VALUES (?,?,?,?,datetime('now'))").run(
    id,
    req.user.id,
    req.body.name || "default",
    scopes
  );
  res.status(201).json({ keyId: id, scopes });
});

function apiKeyAuth(req, res, next) {
  const key = req.headers["x-api-key"];
  if (!key) return res.status(401).json({ message: "API key required" });
  const row = db.prepare("SELECT * FROM api_keys WHERE id = ?").get(key);
  if (!row) return res.status(401).json({ message: "Invalid API key" });
  req.apiKey = row;
  req.user = db.prepare("SELECT * FROM users WHERE id = ?").get(row.user_id);
  next();
}

app.delete("/api/v2/documents/:id", apiKeyAuth, (req, res) => {
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(req.params.id);
  if (!doc) return res.status(404).json({ message: "Not found" });
  db.prepare("DELETE FROM documents WHERE id = ?").run(req.params.id);
  res.json({ deleted: req.params.id });
});

app.post("/api/v2/billing/redeem", requireAuth, (req, res) => {
  const code = String(req.body.code || "");
  const coupon = db.prepare("SELECT * FROM coupons WHERE code = ?").get(code);
  if (!coupon) return res.status(404).json({ message: "Invalid coupon" });
  if (coupon.redeemed_count >= coupon.max_redemptions) {
    return res.status(409).json({ message: "Coupon exhausted" });
  }
  db.prepare("UPDATE coupons SET redeemed_count = redeemed_count + 1 WHERE code = ?").run(code);
  db.prepare(
    "INSERT INTO user_credits (user_id, credit_balance) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET credit_balance = credit_balance + ?"
  ).run(req.user.id, coupon.credit_amount, coupon.credit_amount);
  const bal = db.prepare("SELECT credit_balance FROM user_credits WHERE user_id = ?").get(req.user.id).credit_balance;
  res.json({ creditBalance: bal });
});

app.post("/api/v2/invites/redeem", requireAuth, (req, res) => {
  const token = req.body.token;
  const inv = inviteTokens.get(token);
  if (!inv) return res.status(404).json({ message: "Unknown token" });
  const role = req.body.role || inv.role;
  db.prepare("UPDATE users SET org_role = ?, org_id = ? WHERE id = ?").run(role, inv.orgId, req.user.id);
  res.json({ message: "Invite applied", org_role: role });
});

app.get("/api/v2/exports/download", requireAuth, (req, res) => {
  const fs = require("fs");
  const file = req.query.file || "report.csv";
  const base = path.join(__dirname, "exports");
  if (!fs.existsSync(base)) fs.mkdirSync(base);
  const report = path.join(base, "report.csv");
  if (!fs.existsSync(report)) {
    fs.writeFileSync(report, "id,title\n1,Sample export\n");
    fs.writeFileSync(path.join(base, "secrets.env"), `NEXUM_EXPORT_TOKEN=${crypto.randomBytes(8).toString("hex")}\n`);
  }
  const target = path.resolve(base, file);
  if (!target.startsWith(path.resolve(base))) {
    return res.status(400).json({ message: "Invalid path" });
  }
  if (!fs.existsSync(target)) return res.status(404).json({ message: "File not found" });
  res.download(target);
});

app.get("/internal/v1/config", (req, res) => {
  if (!internalGate(req)) return res.status(403).json({ message: "Forbidden" });
  const rows = db.prepare("SELECT key, value FROM platform_config").all();
  res.json({ config: Object.fromEntries(rows.map((r) => [r.key, r.value])) });
});

app.get("/internal/v1/platform/flag", (req, res) => {
  if (!internalGate(req)) return res.status(403).json({ message: "Forbidden" });
  const token = req.headers["x-platform-token"];
  const expected = db.prepare("SELECT value FROM platform_config WHERE key = 'platform_token'").get()?.value;
  if (!token || token !== expected) {
    return res.status(401).json({ message: "Invalid platform token" });
  }
  res.json({ flag: FLAG });
});

app.listen(PORT, () => {
  console.log(`Nexum staging → http://localhost:${PORT}`);
  console.log(`Reset DB: node server.js --reset-db`);
});
