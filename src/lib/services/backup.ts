import fs from "node:fs";
import path from "node:path";
import { getDb, nowIso, withTransaction } from "@/lib/db";
import type {
  CashMovementRow,
  CustomerRow,
  ExpenseRow,
  SettingsRow,
  TransactionRow,
} from "@/lib/types";
import { logAudit } from "./audit";
import { ServiceError } from "./errors";
import { getSettingsForUser } from "./settings";

export interface BackupPayload {
  app: "NexaExchange";
  version: 1;
  exportedAt: string;
  businessSettings: Omit<SettingsRow, "user_id" | "created_at" | "updated_at">;
  customers: Omit<CustomerRow, "user_id">[];
  transactions: Omit<TransactionRow, "user_id">[];
  cashMovements: Omit<CashMovementRow, "user_id">[];
  expenses: Omit<ExpenseRow, "user_id">[];
}

export function buildBackup(userId: string): BackupPayload {
  const db = getDb();
  const settings = getSettingsForUser(userId);
  const { user_id: _s, created_at: _sc, updated_at: _su, ...settingsRest } = settings;
  void _s;
  void _sc;
  void _su;

  const customers = db
    .prepare("SELECT * FROM customers WHERE user_id = ? ORDER BY name")
    .all(userId) as unknown as CustomerRow[];
  const transactions = db
    .prepare("SELECT * FROM transactions WHERE user_id = ? ORDER BY occurred_at")
    .all(userId) as unknown as TransactionRow[];
  const cashMovements = db
    .prepare("SELECT * FROM cash_movements WHERE user_id = ? ORDER BY occurred_at")
    .all(userId) as unknown as CashMovementRow[];
  const expenses = db
    .prepare("SELECT * FROM expenses WHERE user_id = ? ORDER BY occurred_at")
    .all(userId) as unknown as ExpenseRow[];

  const strip = <T extends { user_id: string }>(row: T): Omit<T, "user_id"> => {
    const { user_id: _ignored, ...rest } = row;
    void _ignored;
    return rest;
  };

  return {
    app: "NexaExchange",
    version: 1,
    exportedAt: nowIso(),
    businessSettings: settingsRest,
    customers: customers.map(strip),
    transactions: transactions.map(strip),
    cashMovements: cashMovements.map(strip),
    expenses: expenses.map(strip),
  };
}

function requireArray(value: unknown, name: string): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new ServiceError(`Backup is missing the ${name} list.`);
  return value as Record<string, unknown>[];
}

const asString = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : value === null || value === undefined ? fallback : String(value);
const asNumber = (value: unknown): number => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};
const reciprocal = (value: number): string => (1 / value).toFixed(6);
/** Backups made before the batta model stored INR-per-NPR rates, always below 1. */
const isLegacyRate = (value: string): boolean => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 && num < 1;
};

export function restoreBackup(userId: string, payload: unknown): {
  customers: number;
  transactions: number;
  cashMovements: number;
  expenses: number;
} {
  if (!payload || typeof payload !== "object") throw new ServiceError("The backup file is not valid JSON.");
  const data = payload as Partial<BackupPayload>;
  if (data.app !== "NexaExchange" || data.version !== 1) {
    throw new ServiceError("This file is not a NexaExchange backup (version 1).");
  }
  const customers = requireArray(data.customers, "customers");
  const transactions = requireArray(data.transactions, "transactions");
  const cashMovements = requireArray(data.cashMovements, "cash movements");
  const expenses = requireArray(data.expenses, "expenses");
  if (transactions.length > 200_000) throw new ServiceError("Backup is too large to restore.");

  const settings = data.businessSettings;
  if (settings && typeof settings === "object") {
    const rounding = asString((settings as Record<string, unknown>).rounding_mode, "half-up");
    if (!["half-up", "down", "up"].includes(rounding)) {
      throw new ServiceError("Backup settings contain an invalid rounding mode.");
    }
  }

  return withTransaction((db) => {
    db.prepare("DELETE FROM transactions WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM cash_movements WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM expenses WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM customers WHERE user_id = ?").run(userId);

    if (settings && typeof settings === "object") {
      const s = settings as Record<string, unknown>;
      const rawRate = asString(s.default_rate, "1.6");
      const defaultRate = isLegacyRate(rawRate) ? reciprocal(Number(rawRate)) : rawRate;
      const storedCustomerRate = asNumber(s.default_customer_rate);
      let defaultCustomerRate: string;
      if (storedCustomerRate > 0) {
        defaultCustomerRate = asString(s.default_customer_rate);
      } else {
        const oldPct = asNumber(s.default_commission_pct);
        const factor = 1 - oldPct / 100;
        defaultCustomerRate =
          isLegacyRate(rawRate) && factor > 0
            ? reciprocal(Number(rawRate) * factor)
            : "1.615";
      }

      db.prepare(
        `UPDATE business_settings SET
          business_name = ?, contact_number = ?, address = ?, logo_data_url = ?,
          receipt_footer = ?, default_rate = ?, default_customer_rate = ?,
          currency_precision = ?, rounding_mode = ?, opening_npr_minor = ?,
          opening_inr_minor = ?, default_payment_method = ?, updated_at = ?
         WHERE user_id = ?`
      ).run(
        asString(s.business_name, "NexaExchange Business"),
        asString(s.contact_number),
        asString(s.address),
        s.logo_data_url ? asString(s.logo_data_url) : null,
        asString(s.receipt_footer, "Thank you for your business."),
        defaultRate,
        defaultCustomerRate,
        Math.min(Math.max(asNumber(s.currency_precision), 0), 2),
        asString(s.rounding_mode, "half-up"),
        Math.max(asNumber(s.opening_npr_minor), 0),
        Math.max(asNumber(s.opening_inr_minor), 0),
        asString(s.default_payment_method, "Cash"),
        nowIso(),
        userId
      );
    }

    const insertCustomer = db.prepare(
      `INSERT OR IGNORE INTO customers (id, user_id, name, phone, notes, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
    );
    for (const row of customers) {
      insertCustomer.run(
        asString(row.id),
        userId,
        asString(row.name, "Customer"),
        asString(row.phone),
        asString(row.notes),
        asString(row.created_at, nowIso()),
        asString(row.updated_at, nowIso())
      );
    }

    const insertTxn = db.prepare(
      `INSERT OR IGNORE INTO transactions (
        id, user_id, client_ref, customer_id, customer_name, customer_phone, occurred_at,
        day_key, month_key, npr_minor, rate, gross_inr_minor, customer_rate,
        commission_inr_minor, final_payable_minor, actual_paid_minor, payment_method, notes,
        status, receipt_no, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    );
    let restoredTxns = 0;
    for (const row of transactions) {
      const occurredAt = asString(row.occurred_at);
      const dayKey = asString(row.day_key) || occurredAt.slice(0, 10);
      const status = asString(row.status, "completed");
      const rawRate = asString(row.rate, "1.6");
      const marketRate = isLegacyRate(rawRate) ? reciprocal(Number(rawRate)) : rawRate;
      const nprMinor = Math.max(asNumber(row.npr_minor), 0);
      const payableMinor = Math.max(asNumber(row.final_payable_minor), 0);
      const customerRate =
        asNumber(row.customer_rate) > 0
          ? asString(row.customer_rate)
          : nprMinor > 0 && payableMinor > 0
            ? (nprMinor / payableMinor).toFixed(6)
            : marketRate;
      const result = insertTxn.run(
        asString(row.id),
        userId,
        asString(row.client_ref, asString(row.id)),
        row.customer_id ? asString(row.customer_id) : null,
        asString(row.customer_name),
        asString(row.customer_phone),
        occurredAt || nowIso(),
        dayKey,
        asString(row.month_key) || dayKey.slice(0, 7),
        nprMinor,
        marketRate,
        Math.max(asNumber(row.gross_inr_minor), 0),
        customerRate,
        Math.max(asNumber(row.commission_inr_minor), 0),
        Math.max(asNumber(row.final_payable_minor), 0),
        Math.max(asNumber(row.actual_paid_minor), 0),
        asString(row.payment_method, "Cash"),
        asString(row.notes),
        ["pending", "completed", "cancelled"].includes(status) ? status : "completed",
        asString(row.receipt_no, asString(row.id)),
        asString(row.created_at, nowIso()),
        asString(row.updated_at, nowIso())
      );
      restoredTxns += Number(result.changes) || 0;
    }

    const insertCash = db.prepare(
      `INSERT OR IGNORE INTO cash_movements (
        id, user_id, currency, direction, amount_minor, source, transaction_id,
        reason, notes, occurred_at, day_key, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    );
    let restoredCash = 0;
    for (const row of cashMovements) {
      const direction = asString(row.direction) === "out" ? "out" : "in";
      const currency = asString(row.currency) === "INR" ? "INR" : "NPR";
      const occurredAt = asString(row.occurred_at, nowIso());
      const result = insertCash.run(
        asString(row.id),
        userId,
        currency,
        direction,
        Math.max(asNumber(row.amount_minor), 0),
        asString(row.source) === "transaction" ? "transaction" : "manual",
        row.transaction_id ? asString(row.transaction_id) : null,
        asString(row.reason),
        asString(row.notes),
        occurredAt,
        asString(row.day_key) || occurredAt.slice(0, 10),
        asString(row.created_at, nowIso())
      );
      restoredCash += Number(result.changes) || 0;
    }

    const insertExpense = db.prepare(
      `INSERT OR IGNORE INTO expenses (
        id, user_id, category, amount_minor, currency, occurred_at, day_key, month_key,
        description, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    );
    let restoredExpenses = 0;
    for (const row of expenses) {
      const occurredAt = asString(row.occurred_at, nowIso());
      const dayKey = asString(row.day_key) || occurredAt.slice(0, 10);
      const result = insertExpense.run(
        asString(row.id),
        userId,
        asString(row.category, "Other"),
        Math.max(asNumber(row.amount_minor), 0),
        asString(row.currency) === "INR" ? "INR" : "NPR",
        occurredAt,
        dayKey,
        asString(row.month_key) || dayKey.slice(0, 7),
        asString(row.description),
        asString(row.created_at, nowIso()),
        asString(row.updated_at, nowIso())
      );
      restoredExpenses += Number(result.changes) || 0;
    }

    logAudit(db, userId, "system", "backup", "restored", {
      customers: customers.length,
      transactions: restoredTxns,
      cashMovements: restoredCash,
      expenses: restoredExpenses,
    });

    return {
      customers: customers.length,
      transactions: restoredTxns,
      cashMovements: restoredCash,
      expenses: restoredExpenses,
    };
  });
}

export function createSqliteBackup(): { filePath: string; fileName: string; cleanup: () => void } {
  const db = getDb();
  const tmpDir = path.join(process.cwd(), "data", "tmp");
  fs.mkdirSync(tmpDir, { recursive: true });
  const fileName = `nexaexchange-${new Date().toISOString().replace(/[:.]/g, "-")}.db`;
  const filePath = path.join(tmpDir, fileName);
  const escaped = filePath.replaceAll("'", "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  return {
    filePath,
    fileName,
    cleanup: () => {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignore
      }
    },
  };
}
