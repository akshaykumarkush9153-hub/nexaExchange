import { getDb, nowIso, withTransaction } from "@/lib/db";
import type {
  CashAccountRow,
  CashMovementRow,
  CustomerRow,
  DailyClosingRow,
  ExpenseRow,
  NotificationRow,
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
  dailyClosings?: Omit<DailyClosingRow, "user_id">[];
  cashAccounts?: Omit<CashAccountRow, "user_id">[];
  notifications?: Omit<NotificationRow, "user_id">[];
}

export async function buildBackup(userId: string): Promise<BackupPayload> {
  const db = getDb();
  const settings = await getSettingsForUser(userId);
  const { user_id: _s, created_at: _sc, updated_at: _su, ...settingsRest } = settings;
  void _s;
  void _sc;
  void _su;

  const customers = await db
    .prepare("SELECT * FROM customers WHERE user_id = ? ORDER BY name")
    .all<CustomerRow>(userId);
  const transactions = await db
    .prepare("SELECT * FROM transactions WHERE user_id = ? ORDER BY occurred_at")
    .all<TransactionRow>(userId);
  const cashMovements = await db
    .prepare("SELECT * FROM cash_movements WHERE user_id = ? ORDER BY occurred_at")
    .all<CashMovementRow>(userId);
  const expenses = await db
    .prepare("SELECT * FROM expenses WHERE user_id = ? ORDER BY occurred_at")
    .all<ExpenseRow>(userId);
  const dailyClosings = await db
    .prepare("SELECT * FROM daily_closings WHERE user_id = ? ORDER BY close_date")
    .all<DailyClosingRow>(userId);
  const cashAccounts = await db
    .prepare("SELECT * FROM cash_accounts WHERE user_id = ? ORDER BY currency")
    .all<CashAccountRow>(userId);
  const notifications = await db
    .prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at")
    .all<NotificationRow>(userId);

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
    dailyClosings: dailyClosings.map(strip),
    cashAccounts: cashAccounts.map(strip),
    notifications: notifications.map(strip),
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

export async function restoreBackup(userId: string, payload: unknown): Promise<{
  customers: number;
  transactions: number;
  cashMovements: number;
  expenses: number;
}> {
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

  return withTransaction(async (db) => {
    await db.prepare("DELETE FROM daily_closings WHERE user_id = ?").run(userId);
    await db.prepare("DELETE FROM notifications WHERE user_id = ?").run(userId);
    await db.prepare("DELETE FROM cash_accounts WHERE user_id = ?").run(userId);
    await db.prepare("DELETE FROM transactions WHERE user_id = ?").run(userId);
    await db.prepare("DELETE FROM cash_movements WHERE user_id = ?").run(userId);
    await db.prepare("DELETE FROM expenses WHERE user_id = ?").run(userId);
    await db.prepare("DELETE FROM customers WHERE user_id = ?").run(userId);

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
      const commissionMethod =
        asString(s.default_commission_method, "batta") === "percentage" ? "percentage" : "batta";
      const rawPercent = asString(s.default_commission_percent, "2");
      const commissionPercent = /^\d{1,2}(\.\d{1,4})?$/.test(rawPercent) ? rawPercent : "2";

      await db.prepare(
        `UPDATE business_settings SET
          business_name = ?, contact_number = ?, address = ?, logo_data_url = ?,
          receipt_footer = ?, default_rate = ?, default_customer_rate = ?,
          currency_precision = ?, rounding_mode = ?, opening_npr_minor = ?,
          opening_inr_minor = ?, default_payment_method = ?,
          default_commission_method = ?, default_commission_percent = ?,
          favourite_currencies = ?, closing_require_actual = ?, notification_preferences = ?,
          updated_at = ?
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
        commissionMethod,
        commissionPercent,
        asString(s.favourite_currencies, ""),
        asNumber(s.closing_require_actual) === 0 ? 0 : 1,
        asString(s.notification_preferences, "{}") || "{}",
        nowIso(),
        userId
      );
    }

    const insertCustomer = db.prepare(
      `INSERT INTO customers (id, user_id, name, phone, address, notes, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?) ON CONFLICT DO NOTHING`
    );
    for (const row of customers) {
      await insertCustomer.run(
        asString(row.id),
        userId,
        asString(row.name, "Customer"),
        asString(row.phone),
        asString(row.address),
        asString(row.notes),
        asString(row.created_at, nowIso()),
        asString(row.updated_at, nowIso())
      );
    }

    const insertTxn = db.prepare(
      `INSERT INTO transactions (
        id, user_id, client_ref, customer_id, customer_name, customer_phone, occurred_at,
        day_key, month_key, npr_minor, rate, gross_inr_minor, customer_rate,
        commission_inr_minor, final_payable_minor, actual_paid_minor, payment_method, notes,
        status, receipt_no, is_demo, created_at, updated_at,
        from_currency, to_currency, from_minor, to_gross_minor, to_actual_paid_minor,
        commission_to_minor, market_rate, business_rate, commission_method, commission_percent
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT DO NOTHING`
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
      const fromCurrency = asString(row.from_currency, "NPR").toUpperCase() || "NPR";
      const toCurrency = asString(row.to_currency, "INR").toUpperCase() || "INR";
      const commissionMethod = asString(row.commission_method, "batta") === "percentage" ? "percentage" : "batta";
      const hasExtended = row.from_minor !== undefined && row.from_minor !== null;
      const result = await insertTxn.run(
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
        ["pending", "partially_paid", "completed", "cancelled", "refunded"].includes(status)
          ? status
          : "completed",
        asString(row.receipt_no, asString(row.id)),
        asString(row.created_at, nowIso()),
        asString(row.updated_at, nowIso()),
        fromCurrency,
        toCurrency,
        hasExtended ? Math.max(asNumber(row.from_minor), 0) : nprMinor,
        hasExtended ? Math.max(asNumber(row.to_gross_minor), 0) : Math.max(asNumber(row.gross_inr_minor), 0),
        hasExtended
          ? Math.max(asNumber(row.to_actual_paid_minor), 0)
          : Math.max(asNumber(row.actual_paid_minor), 0),
        hasExtended
          ? Math.max(asNumber(row.commission_to_minor), 0)
          : Math.max(asNumber(row.commission_inr_minor), 0),
        asString(row.market_rate, marketRate) || marketRate,
        asString(row.business_rate, customerRate) || customerRate,
        commissionMethod,
        commissionMethod === "percentage" ? asString(row.commission_percent, "2") || "2" : null
      );
      restoredTxns += Number(result.changes) || 0;
    }

    const insertCash = db.prepare(
      `INSERT INTO cash_movements (
        id, user_id, currency, direction, amount_minor, source, transaction_id,
        reason, notes, occurred_at, day_key, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?) ON CONFLICT DO NOTHING`
    );
    let restoredCash = 0;
    for (const row of cashMovements) {
      const direction = asString(row.direction) === "out" ? "out" : "in";
      const currencyRaw = asString(row.currency, "NPR").toUpperCase();
      const currency = /^[A-Z]{3}$/.test(currencyRaw) ? currencyRaw : "NPR";
      const occurredAt = asString(row.occurred_at, nowIso());
      const result = await insertCash.run(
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
      `INSERT INTO expenses (
        id, user_id, category, amount_minor, currency, payment_method, occurred_at, day_key, month_key,
        description, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?) ON CONFLICT DO NOTHING`
    );
    let restoredExpenses = 0;
    for (const row of expenses) {
      const occurredAt = asString(row.occurred_at, nowIso());
      const dayKey = asString(row.day_key) || occurredAt.slice(0, 10);
      const result = await insertExpense.run(
        asString(row.id),
        userId,
        asString(row.category, "Other"),
        Math.max(asNumber(row.amount_minor), 0),
        asString(row.currency) === "INR" ? "INR" : "NPR",
        asString(row.payment_method, "Cash") || "Cash",
        occurredAt,
        dayKey,
        asString(row.month_key) || dayKey.slice(0, 7),
        asString(row.description),
        asString(row.created_at, nowIso()),
        asString(row.updated_at, nowIso())
      );
      restoredExpenses += Number(result.changes) || 0;
    }

    let restoredClosings = 0;
    if (Array.isArray(data.dailyClosings)) {
      const insertClosing = db.prepare(
        `INSERT INTO daily_closings (
          id, user_id, close_date, status, snapshot,
          expected_npr_minor, actual_npr_minor, difference_npr_minor,
          expected_inr_minor, actual_inr_minor, difference_inr_minor,
          notes, closed_by, closed_by_name, closed_at, amended_at, amended_by_name, amend_reason,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT DO NOTHING`
      );
      for (const row of data.dailyClosings as unknown as Record<string, unknown>[]) {
        const result = await insertClosing.run(
          asString(row.id),
          userId,
          asString(row.close_date),
          asString(row.status) === "amended" ? "amended" : "closed",
          asString(row.snapshot, "{}") || "{}",
          asNumber(row.expected_npr_minor),
          asNumber(row.actual_npr_minor),
          asNumber(row.difference_npr_minor),
          asNumber(row.expected_inr_minor),
          asNumber(row.actual_inr_minor),
          asNumber(row.difference_inr_minor),
          asString(row.notes),
          asString(row.closed_by, userId) || userId,
          asString(row.closed_by_name),
          asString(row.closed_at, nowIso()),
          row.amended_at ? asString(row.amended_at) : null,
          asString(row.amended_by_name),
          asString(row.amend_reason),
          asString(row.created_at, nowIso()),
          asString(row.updated_at, nowIso())
        );
        restoredClosings += Number(result.changes) || 0;
      }
    }

    let restoredAccounts = 0;
    if (Array.isArray(data.cashAccounts)) {
      const insertAccount = db.prepare(
        `INSERT INTO cash_accounts (user_id, currency, opening_minor, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, currency) DO UPDATE SET
           opening_minor = EXCLUDED.opening_minor, updated_at = EXCLUDED.updated_at`
      );
      for (const row of data.cashAccounts as unknown as Record<string, unknown>[]) {
        const currency = asString(row.currency).toUpperCase();
        if (!/^[A-Z]{3}$/.test(currency)) continue;
        await insertAccount.run(
          userId,
          currency,
          Math.max(asNumber(row.opening_minor), 0),
          asString(row.created_at, nowIso()),
          asString(row.updated_at, nowIso())
        );
        restoredAccounts += 1;
      }
    }

    if (Array.isArray(data.notifications)) {
      const insertNotification = db.prepare(
        `INSERT INTO notifications (
          id, user_id, type, severity, title, message, link, dedupe_key,
          entity_type, entity_id, read_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key <> '' DO NOTHING`
      );
      for (const row of data.notifications as unknown as Record<string, unknown>[]) {
        await insertNotification
          .run(
            asString(row.id),
            userId,
            asString(row.type, "system"),
            asString(row.severity, "info"),
            asString(row.title, "Notification"),
            asString(row.message),
            asString(row.link),
            asString(row.dedupe_key),
            asString(row.entity_type),
            asString(row.entity_id),
            row.read_at ? asString(row.read_at) : null,
            asString(row.created_at, nowIso())
          )
          .catch(() => undefined);
      }
    }

    await logAudit(db, userId, "system", "backup", "restored", {
      customers: customers.length,
      transactions: restoredTxns,
      cashMovements: restoredCash,
      expenses: restoredExpenses,
      dailyClosings: restoredClosings,
      cashAccounts: restoredAccounts,
    });

    return {
      customers: customers.length,
      transactions: restoredTxns,
      cashMovements: restoredCash,
      expenses: restoredExpenses,
    };
  });
}
