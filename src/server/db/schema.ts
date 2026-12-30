// Database schema. Security data (credentials, sessions, tokens, publish links, audit) is relational;
// portfolio entities (models, torts, lines…) are stored as JSON documents keyed by collection and id.
export const SCHEMA_VERSION = 4;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS docs (collection TEXT NOT NULL, id TEXT NOT NULL, pos INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL, PRIMARY KEY (collection, id));
CREATE TABLE IF NOT EXISTS credentials (
  user_id TEXT PRIMARY KEY,
  password_hash TEXT,
  password_changed_at TEXT,
  totp_secret TEXT,
  totp_pending_secret TEXT,
  totp_last_step INTEGER,
  must_change_password INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  auth_method TEXT NOT NULL,
  publish_link_id TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_link ON sessions (publish_link_id);
CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS auth_tokens_user ON auth_tokens (user_id, kind);
CREATE TABLE IF NOT EXISTS publish_links (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  model_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER,
  revoked_by TEXT,
  last_used_at INTEGER,
  use_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS publish_links_model ON publish_links (model_id, user_id);
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  user_id TEXT,
  user_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT
);
CREATE INDEX IF NOT EXISTS audit_at ON audit_log (at);
CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, content_type TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_clients (
  client_id TEXT PRIMARY KEY,
  client_name TEXT,
  redirect_uris TEXT NOT NULL,
  token_endpoint_auth_method TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  resource TEXT NOT NULL,
  scope TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS oauth_codes_user ON oauth_codes (user_id);
CREATE TABLE IF NOT EXISTS oauth_tokens (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  resource TEXT NOT NULL,
  scope TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  replaced_by TEXT,
  last_used_at INTEGER
);
CREATE INDEX IF NOT EXISTS oauth_tokens_user ON oauth_tokens (user_id, kind);
CREATE TABLE IF NOT EXISTS mcp_confirmations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  args_hash TEXT NOT NULL,
  preview_json TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  approved_at INTEGER,
  used_at INTEGER,
  result_json TEXT
);
CREATE INDEX IF NOT EXISTS mcp_confirmations_user ON mcp_confirmations (user_id, status);
CREATE TABLE IF NOT EXISTS mcp_activity (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  user_id TEXT,
  user_name TEXT NOT NULL,
  tool TEXT NOT NULL,
  ok INTEGER NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  detail TEXT,
  confirmation_id TEXT
);
CREATE INDEX IF NOT EXISTS mcp_activity_at ON mcp_activity (at);
CREATE INDEX IF NOT EXISTS mcp_activity_user ON mcp_activity (user_id);
CREATE TABLE IF NOT EXISTS mcp_writes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  args_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS mcp_writes_lookup ON mcp_writes (user_id, tool, args_hash, created_at)
`;

/** Upgrades for databases created by an earlier schema version (each runs once, in order). */
export const UPGRADES: Record<number, string[]> = {
  2: ["ALTER TABLE credentials ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0"],
  3: [
    `CREATE TABLE IF NOT EXISTS oauth_clients (
      client_id TEXT PRIMARY KEY, client_name TEXT, redirect_uris TEXT NOT NULL,
      token_endpoint_auth_method TEXT NOT NULL, created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS oauth_codes (
      code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, user_id TEXT NOT NULL, redirect_uri TEXT NOT NULL,
      code_challenge TEXT NOT NULL, resource TEXT NOT NULL, scope TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER
    )`,
    "CREATE INDEX IF NOT EXISTS oauth_codes_user ON oauth_codes (user_id)",
    `CREATE TABLE IF NOT EXISTS oauth_tokens (
      token_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id TEXT NOT NULL, client_id TEXT NOT NULL,
      resource TEXT NOT NULL, scope TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
      revoked_at INTEGER, replaced_by TEXT, last_used_at INTEGER
    )`,
    "CREATE INDEX IF NOT EXISTS oauth_tokens_user ON oauth_tokens (user_id, kind)",
    `CREATE TABLE IF NOT EXISTS mcp_confirmations (
      id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, tool TEXT NOT NULL,
      args_hash TEXT NOT NULL, preview_json TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL, approved_at INTEGER, used_at INTEGER, result_json TEXT
    )`,
    "CREATE INDEX IF NOT EXISTS mcp_confirmations_user ON mcp_confirmations (user_id, status)",
    `CREATE TABLE IF NOT EXISTS mcp_activity (
      id TEXT PRIMARY KEY, at TEXT NOT NULL, user_id TEXT, user_name TEXT NOT NULL, tool TEXT NOT NULL,
      ok INTEGER NOT NULL, entity_type TEXT, entity_id TEXT, detail TEXT, confirmation_id TEXT
    )`,
    "CREATE INDEX IF NOT EXISTS mcp_activity_at ON mcp_activity (at)",
    "CREATE INDEX IF NOT EXISTS mcp_activity_user ON mcp_activity (user_id)",
  ],
  4: [
    `CREATE TABLE IF NOT EXISTS mcp_writes (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, tool TEXT NOT NULL,
      args_hash TEXT NOT NULL, result_json TEXT NOT NULL, created_at INTEGER NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS mcp_writes_lookup ON mcp_writes (user_id, tool, args_hash, created_at)",
  ],
};
