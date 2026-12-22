-- PharmaGuard AI: PostgreSQL schema for Supabase
-- Run once in Supabase -> SQL Editor. Safe to run again (everything is IF NOT EXISTS).
-- The app also creates these tables on first start, so this file is optional but lets you
-- set up and inspect the database before the first deploy.
--
-- Notes
-- * Dates/timestamps are stored as ISO-8601 TEXT on purpose: the app writes and compares
--   them as strings (identical code path for SQLite and Postgres).
-- * JSON payloads (runs.result, runs.receipt, runs.decision, orders.details) are TEXT
--   holding JSON written by the app.
-- * Row Level Security is enabled with NO policies: Supabase's public REST API (anon /
--   authenticated keys) cannot read or write these tables. The app connects directly as
--   the database owner (DATABASE_URL), which is not affected by RLS.
-- * Users/sessions are not stored in the database: login uses one shared password
--   (PHARMAGUARD_PASSWORD) and stateless HMAC-signed tokens (PHARMAGUARD_SESSION_SECRET).

BEGIN;

-- ============ Tool service: pharmacy inventory, suppliers, orders ============

CREATE TABLE IF NOT EXISTS products (
  sku       TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  category  TEXT NOT NULL,
  cost      DOUBLE PRECISION NOT NULL CHECK (cost >= 0),
  minimum   INTEGER NOT NULL CHECK (minimum >= 0),   -- minimum stock level
  updated   TEXT NOT NULL                             -- ISO timestamp
);

CREATE TABLE IF NOT EXISTS batches (
  id        TEXT PRIMARY KEY,
  sku       TEXT NOT NULL REFERENCES products(sku),
  quantity  INTEGER NOT NULL CHECK (quantity >= 0),
  expiry    TEXT NOT NULL                             -- ISO date
);

CREATE TABLE IF NOT EXISTS sales (
  sku       TEXT REFERENCES products(sku),
  day       TEXT,                                     -- ISO date
  quantity  INTEGER NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (sku, day)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  lead_days  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS offers (
  id           TEXT PRIMARY KEY,
  sku          TEXT REFERENCES products(sku),
  supplier_id  TEXT REFERENCES suppliers(id),
  price        DOUBLE PRECISION NOT NULL CHECK (price > 0),
  stock        INTEGER NOT NULL,
  min_order    INTEGER NOT NULL,
  bonus_every  INTEGER NOT NULL,                      -- e.g. buy 10 ...
  bonus_units  INTEGER NOT NULL                       -- ... get 1 free
);

CREATE TABLE IF NOT EXISTS orders (
  id          TEXT PRIMARY KEY,
  request_id  TEXT UNIQUE,                            -- idempotency key
  created     TEXT NOT NULL,
  details     TEXT NOT NULL,                          -- JSON order lines
  status      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_batches_sku     ON batches(sku);
CREATE INDEX IF NOT EXISTS idx_orders_status   ON orders(status);

-- ============ Core app: agent runs, execution traces, imports, settings ============

CREATE TABLE IF NOT EXISTS runs (
  id        TEXT PRIMARY KEY,                         -- RUN-XXXXXXXXXX
  created   TEXT,
  goal      TEXT,
  scope     TEXT,
  status    TEXT,                                     -- running / awaiting_approval / approved / rejected / failed
  result    TEXT,                                     -- JSON: findings, lines, gaps, funding, run_stats, summaries
  receipt   TEXT,                                     -- JSON: verified order receipt
  decision  TEXT                                      -- JSON: pharmacist decision
);

CREATE TABLE IF NOT EXISTS events (                   -- execution trace
  id       BIGSERIAL PRIMARY KEY,
  run_id   TEXT,
  created  TEXT,
  agent    TEXT,
  action   TEXT,
  status   TEXT,
  detail   TEXT
);

CREATE TABLE IF NOT EXISTS imports (
  id        BIGSERIAL PRIMARY KEY,
  created   TEXT,
  filename  TEXT,
  rows      INTEGER,
  products  INTEGER
);

CREATE TABLE IF NOT EXISTS settings (                 -- single row, id = 1
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  budget       DOUBLE PRECISION,
  horizon      INTEGER,
  expiry_days  INTEGER,
  language     TEXT
);

CREATE INDEX IF NOT EXISTS idx_events_run ON events(run_id);

INSERT INTO settings VALUES (1, 200, 14, 60, 'en') ON CONFLICT (id) DO NOTHING;

-- ============ Claim e-mail delivery log ============

CREATE TABLE IF NOT EXISTS claim_mail (
  event_id   TEXT PRIMARY KEY,
  ref        TEXT NOT NULL,
  stamp      BIGINT NOT NULL,
  recipient  TEXT NOT NULL,
  status     TEXT NOT NULL,                           -- pending / accepted / unknown / failed ...
  channel    TEXT NOT NULL
);

-- At most one active delivery per claim and channel.
CREATE UNIQUE INDEX IF NOT EXISTS claim_once ON claim_mail(ref, channel)
  WHERE status IN ('pending', 'accepted', 'unknown');

-- ============ Lock down Supabase's public REST API ============

ALTER TABLE products   ENABLE ROW LEVEL SECURITY;
ALTER TABLE batches    ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales      ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers  ENABLE ROW LEVEL SECURITY;
ALTER TABLE offers     ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders     ENABLE ROW LEVEL SECURITY;
ALTER TABLE runs       ENABLE ROW LEVEL SECURITY;
ALTER TABLE events     ENABLE ROW LEVEL SECURITY;
ALTER TABLE imports    ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings   ENABLE ROW LEVEL SECURITY;
ALTER TABLE claim_mail ENABLE ROW LEVEL SECURITY;

COMMIT;

-- ============ Verify (run separately after the script) ============
-- SELECT table_name, (SELECT relrowsecurity FROM pg_class WHERE relname = table_name) AS rls
--   FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;
-- SELECT * FROM settings;                      -- 1 row: 200 | 14 | 60 | en
-- After the app's first start (demo mode seeds sample data):
-- SELECT count(*) FROM products;               -- 12
-- After an agent run in the app:
-- SELECT id, status, created FROM runs ORDER BY created DESC LIMIT 5;
-- SELECT agent, action, status FROM events ORDER BY id DESC LIMIT 20;
