import { Pool, types, type PoolClient } from "pg";

types.setTypeParser(20, (value) => Number(value));
types.setTypeParser(1700, (value) => Number(value));

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  recovery_hash TEXT,
  is_demo SMALLINT NOT NULL DEFAULT 0,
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
  opening_npr_minor BIGINT NOT NULL DEFAULT 0,
  opening_inr_minor BIGINT NOT NULL DEFAULT 0,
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
  is_demo SMALLINT NOT NULL DEFAULT 0,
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
  npr_minor BIGINT NOT NULL,
  rate TEXT NOT NULL,
  gross_inr_minor BIGINT NOT NULL,
  customer_rate TEXT NOT NULL,
  commission_inr_minor BIGINT NOT NULL,
  final_payable_minor BIGINT NOT NULL,
  actual_paid_minor BIGINT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'completed',
  receipt_no TEXT NOT NULL,
  is_demo SMALLINT NOT NULL DEFAULT 0,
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

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS from_currency TEXT NOT NULL DEFAULT 'NPR';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS to_currency TEXT NOT NULL DEFAULT 'INR';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS from_minor BIGINT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS to_gross_minor BIGINT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS to_actual_paid_minor BIGINT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS commission_to_minor BIGINT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS market_rate TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS business_rate TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS commission_method TEXT NOT NULL DEFAULT 'batta';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS commission_percent TEXT;

ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS default_commission_method TEXT NOT NULL DEFAULT 'batta';
ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS default_commission_percent TEXT NOT NULL DEFAULT '2';
ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS favourite_currencies TEXT NOT NULL DEFAULT '';
ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS closing_require_actual SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS notification_preferences TEXT NOT NULL DEFAULT '{}';

ALTER TABLE customers ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'Cash';

CREATE TABLE IF NOT EXISTS cash_movements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL,
  direction TEXT NOT NULL,
  amount_minor BIGINT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  transaction_id TEXT REFERENCES transactions(id) ON DELETE CASCADE,
  reason TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  day_key TEXT NOT NULL,
  is_demo SMALLINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cash_user_currency_date ON cash_movements(user_id, currency, occurred_at);
CREATE INDEX IF NOT EXISTS idx_cash_user_day ON cash_movements(user_id, day_key);
CREATE INDEX IF NOT EXISTS idx_cash_tx ON cash_movements(transaction_id);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  amount_minor BIGINT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NPR',
  occurred_at TEXT NOT NULL,
  day_key TEXT NOT NULL,
  month_key TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_demo SMALLINT NOT NULL DEFAULT 0,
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

CREATE TABLE IF NOT EXISTS market_exchange_rates (
  code TEXT PRIMARY KEY,
  rate_per_usd NUMERIC NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  fetched_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_exchange_rates (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_currency TEXT NOT NULL,
  to_currency TEXT NOT NULL,
  rate TEXT NOT NULL,
  previous_market_rate TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, from_currency, to_currency)
);

CREATE TABLE IF NOT EXISTS exchange_rate_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_currency TEXT NOT NULL,
  to_currency TEXT NOT NULL,
  previous_rate TEXT,
  new_rate TEXT NOT NULL,
  market_rate TEXT,
  custom_rate TEXT,
  action TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  changed_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_history_user_time ON exchange_rate_history(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_rate_history_user_pair ON exchange_rate_history(user_id, from_currency, to_currency);

CREATE TABLE IF NOT EXISTS cash_accounts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL,
  opening_minor BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, currency)
);

CREATE TABLE IF NOT EXISTS daily_closings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  close_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'closed',
  snapshot TEXT NOT NULL DEFAULT '{}',
  expected_npr_minor BIGINT NOT NULL DEFAULT 0,
  actual_npr_minor BIGINT NOT NULL DEFAULT 0,
  difference_npr_minor BIGINT NOT NULL DEFAULT 0,
  expected_inr_minor BIGINT NOT NULL DEFAULT 0,
  actual_inr_minor BIGINT NOT NULL DEFAULT 0,
  difference_inr_minor BIGINT NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  closed_by TEXT NOT NULL,
  closed_by_name TEXT NOT NULL DEFAULT '',
  closed_at TEXT NOT NULL,
  amended_at TEXT,
  amended_by_name TEXT NOT NULL DEFAULT '',
  amend_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, close_date)
);
CREATE INDEX IF NOT EXISTS idx_closings_user_date ON daily_closings(user_id, close_date);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  dedupe_key TEXT NOT NULL DEFAULT '',
  entity_type TEXT NOT NULL DEFAULT '',
  entity_id TEXT NOT NULL DEFAULT '',
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_time ON notifications(user_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe ON notifications(user_id, dedupe_key) WHERE dedupe_key <> '';
`;

type Queryable = Pick<Pool | PoolClient, "query">;
type DbParam = string | number | boolean | null;

/**
 * SQLite code in this project used positional "?" parameters. Postgres uses
 * $1, $2 ...; converting here keeps the service SQL readable and portable.
 */
export function toPgPlaceholders(sql: string): string {
  let out = "";
  let index = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    if (inSingle) {
      out += char;
      if (char === "'") {
        if (sql[i + 1] === "'") {
          out += "'";
          i += 1;
        } else {
          inSingle = false;
        }
      }
      continue;
    }
    if (inDouble) {
      out += char;
      if (char === '"') inDouble = false;
      continue;
    }
    if (char === "'") {
      inSingle = true;
      out += char;
      continue;
    }
    if (char === '"') {
      inDouble = true;
      out += char;
      continue;
    }
    if (char === "?") {
      index += 1;
      out += `$${index}`;
      continue;
    }
    out += char;
  }
  return out;
}

export class Db {
  private readonly client: Queryable;

  constructor(client: Queryable) {
    this.client = client;
  }

  async query<T = Record<string, unknown>>(text: string, params: DbParam[] = []): Promise<T[]> {
    const result = await this.client.query(text, params);
    return result.rows as T[];
  }

  prepare(text: string) {
    const statement = toPgPlaceholders(text);
    const client = this.client;
    return {
      async get<T = Record<string, unknown>>(...params: DbParam[]): Promise<T | undefined> {
        const result = await client.query(statement, params);
        return result.rows[0] as T | undefined;
      },
      async all<T = Record<string, unknown>>(...params: DbParam[]): Promise<T[]> {
        const result = await client.query(statement, params);
        return result.rows as T[];
      },
      async run(...params: DbParam[]): Promise<{ changes: number }> {
        const result = await client.query(statement, params);
        return { changes: result.rowCount ?? 0 };
      },
    };
  }

  async exec(text: string): Promise<void> {
    await this.client.query(text);
  }
}

type GlobalDb = typeof globalThis & { __nexaPool?: Pool };

function databaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Add the Supabase Postgres connection string to the environment."
    );
  }
  return url;
}

function isLocalDatabase(url: string): boolean {
  return /@(localhost|127\.0\.0\.1)[:/]/.test(url);
}

export function getPool(): Pool {
  const globalForDb = globalThis as GlobalDb;
  if (globalForDb.__nexaPool) return globalForDb.__nexaPool;

  const url = databaseUrl();
  const pool = new Pool({
    connectionString: url,
    max: Math.max(Number(process.env.NEXA_DB_POOL_MAX) || 5, 1),
    idleTimeoutMillis: 8_000,
    connectionTimeoutMillis: 20_000,
    allowExitOnIdle: true,
    ssl: isLocalDatabase(url) ? undefined : { rejectUnauthorized: false },
  });
  pool.on("error", (error) => {
    console.error("Postgres pool error", error);
  });

  globalForDb.__nexaPool = pool;
  return pool;
}

export function getDb(): Db {
  return new Db(getPool());
}

export async function ensureSchema(): Promise<void> {
  await getDb().exec(SCHEMA);
}

export async function withTransaction<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(new Db(client));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore rollback failure
    }
    throw error;
  } finally {
    client.release();
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}
