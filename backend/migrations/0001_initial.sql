CREATE TABLE IF NOT EXISTS orders (
  id           TEXT PRIMARY KEY,
  product_name TEXT NOT NULL CHECK (length(trim(product_name)) > 0),
  quantity     INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 1000000),
  unit         TEXT NOT NULL DEFAULT 'pcs'
               CHECK (unit IN ('pcs', 'boxes', 'packs', 'pallets', 'sets', 'pairs', 'kg', 'g', 'L', 'mL', 'm', 'cm', 'rolls', 'sheets', 'bags', 'drums')),
  status       TEXT NOT NULL DEFAULT 'Pending'
               CHECK (status IN ('Pending', 'In Progress', 'Completed')),
  due_date     TEXT NOT NULL CHECK (due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  created_by   TEXT NOT NULL DEFAULT 'system',
  started_by   TEXT,
  completed_by TEXT,
  dropped_by   TEXT,
  dropped_at   TEXT
);

CREATE INDEX IF NOT EXISTS idx_orders_status_due ON orders (status, due_date);
CREATE INDEX IF NOT EXISTS idx_orders_due_created ON orders (due_date, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_dropped ON orders (dropped_at);

CREATE TABLE IF NOT EXISTS sequences (
  name  TEXT PRIMARY KEY,
  value INTEGER NOT NULL CHECK (value >= 0)
);

INSERT OR IGNORE INTO sequences (name, value) VALUES ('orders', 0);

CREATE TABLE IF NOT EXISTS users (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  username         TEXT NOT NULL CHECK (length(trim(username)) > 0) COLLATE NOCASE UNIQUE,
  email            TEXT COLLATE NOCASE UNIQUE,
  password_hash    TEXT,
  provider         TEXT,
  provider_subject TEXT,
  created_at       TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_provider
  ON users (provider, provider_subject)
  WHERE provider IS NOT NULL AND provider_subject IS NOT NULL;
