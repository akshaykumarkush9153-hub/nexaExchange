import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import Decimal from "decimal.js";
import { seedDemoData } from "./seed";

const SCHEMA = `
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  recovery_hash TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS business_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  business_name TEXT NOT NULL,
  contact_number TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  logo_data_url TEXT,
  receipt_footer TEXT NOT NULL DEFAULT 'Thank you for your business.',
  default_rate TEXT NOT NULL DEFAULT '1.6',
  default_customer_rate TEXT NOT NULL DEFAULT '1.615',
  currency_precision INTEGER NOT NULL DEFAULT 2,
  rounding_mode TEXT NOT NULL DEFAULT 'half-up',
  opening_npr_minor INTEGER NOT NULL DEFAULT 0,
  opening_inr_minor INTEGER NOT NULL DEFAULT 0,
  default_payment_method TEXT NOT NULL DEFAULT 'Cash',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customers_user ON customers(user_id, name);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_ref TEXT NOT NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  day_key TEXT NOT NULL,
  month_key TEXT NOT NULL,
  npr_minor INTEGER NOT NULL,
  rate TEXT NOT NULL,
  gross_inr_minor INTEGER NOT NULL,
  customer_rate TEXT NOT NULL,
  commission_inr_minor INTEGER NOT NULL,
  final_payable_minor INTEGER NOT NULL,
  actual_paid_minor INTEGER NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'completed',
  receipt_no TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, client_ref),
  UNIQUE(user_id, receipt_no)
);
CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_tx_user_status_date ON transactions(user_id, status, occurred_at);
CREATE INDEX IF NOT EXISTS idx_tx_user_month ON transactions(user_id, month_key);
CREATE INDEX IF NOT EXISTS idx_tx_user_day ON transactions(user_id, day_key);
CREATE INDEX IF NOT EXISTS idx_tx_user_customer ON transactions(user_id, customer_id);

CREATE TABLE IF NOT EXISTS cash_movements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL,
  direction TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  transaction_id TEXT REFERENCES transactions(id) ON DELETE CASCADE,
  reason TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  day_key TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cash_user_currency_date ON cash_movements(user_id, currency, occurred_at);
CREATE INDEX IF NOT EXISTS idx_cash_user_day ON cash_movements(user_id, day_key);
CREATE INDEX IF NOT EXISTS idx_cash_tx ON cash_movements(transaction_id);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NPR',
  occurred_at TEXT NOT NULL,
  day_key TEXT NOT NULL,
  month_key TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_exp_user_date ON expenses(user_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_exp_user_month ON expenses(user_id, month_key);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_user_created ON audit_logs(user_id, created_at);
`;

type GlobalDb = typeof globalThis & { __nexaDb?: DatabaseSync };

function tableColumns(db: DatabaseSync, table: "transactions" | "business_settings"): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[];
  return new Set(rows.map((row) => row.name));
}

/**
 * Databases created before the batta model stored INR-per-NPR rates and a
 * commission percentage. Convert them so the stored INR amounts still reconcile:
 * newRate = 1 / oldRate, newCustomerRate = 1 / (oldRate × (1 − pct / 100)).
 */
function migrateToBattaModel(db: DatabaseSync): void {
  const txnCols = tableColumns(db, "transactions");
  if (txnCols.has("commission_pct") && !txnCols.has("customer_rate")) {
    db.exec("ALTER TABLE transactions RENAME COLUMN commission_pct TO customer_rate");
    const rows = db
      .prepare("SELECT id, rate, customer_rate FROM transactions")
      .all() as unknown as { id: string; rate: string; customer_rate: string }[];
    const update = db.prepare("UPDATE transactions SET rate = ?, customer_rate = ? WHERE id = ?");
    for (const row of rows) {
      const oldRate = Number(row.rate);
      if (!Number.isFinite(oldRate) || oldRate <= 0) continue;
      const oldPct = Number(row.customer_rate);
      const factor = new Decimal(1).minus(Number.isFinite(oldPct) ? oldPct : 0).div(100);
      const newRate = new Decimal(1).div(oldRate);
      const newCustomerRate =
        factor.gt(0) ? new Decimal(1).div(new Decimal(oldRate).mul(factor)) : newRate;
      update.run(
        newRate.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(),
        newCustomerRate.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(),
        row.id
      );
    }
  }

  const settingCols = tableColumns(db, "business_settings");
  if (settingCols.has("default_commission_pct") && !settingCols.has("default_customer_rate")) {
    db.exec("ALTER TABLE business_settings RENAME COLUMN default_commission_pct TO default_customer_rate");
    const row = db
      .prepare("SELECT default_rate AS rate, default_customer_rate AS pct FROM business_settings")
      .all() as unknown as { rate: string; pct: string }[];
    const update = db.prepare(
      "UPDATE business_settings SET default_rate = ?, default_customer_rate = ?"
    );
    for (const setting of row) {
      const oldRate = Number(setting.rate);
      if (!Number.isFinite(oldRate) || oldRate <= 0) continue;
      const oldPct = Number(setting.pct);
      const factor = new Decimal(1).minus(Number.isFinite(oldPct) ? oldPct : 0).div(100);
      const newRate = new Decimal(1).div(oldRate);
      const newCustomerRate =
        factor.gt(0) ? new Decimal(1).div(new Decimal(oldRate).mul(factor)) : newRate;
      update.run(
        newRate.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(),
        newCustomerRate.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed()
      );
    }
  }
}

export function dbFilePath(): string {
  const override = process.env.NEXA_DB_PATH?.trim();
  return override ? path.resolve(override) : path.join(process.cwd(), "data", "nexaexchange.db");
}

export function getDb(): DatabaseSync {
  const globalForDb = globalThis as GlobalDb;
  if (globalForDb.__nexaDb) return globalForDb.__nexaDb;

  const file = dbFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });

  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);
  migrateToBattaModel(db);

  const userCount = db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number } | undefined;
  if ((!userCount || userCount.count === 0) && process.env.NEXA_DISABLE_SEED !== "1") {
    seedDemoData(db);
  }

  globalForDb.__nexaDb = db;
  return db;
}

export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback failure
    }
    throw error;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}
