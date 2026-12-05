import {
  DEFAULT_CURRENCY_PRECISION,
  DEFAULT_CUSTOMER_RATE,
  DEFAULT_EXCHANGE_RATE,
  DEFAULT_PAYMENT_METHOD,
} from "@/lib/constants";
import { getDb, nowIso, withTransaction } from "@/lib/db";
import { parseRate } from "@/lib/money";
import type { SettingsRow } from "@/lib/types";
import {
  businessSettingsSchema,
  exchangeSettingsSchema,
  financialSettingsSchema,
} from "@/lib/validation";
import { logAudit } from "./audit";
import { ServiceError } from "./errors";

export function getSettingsForUser(userId: string): SettingsRow {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM business_settings WHERE user_id = ?")
    .get(userId) as SettingsRow | undefined;
  if (existing) return existing;

  const now = nowIso();
  db.prepare(
    `INSERT INTO business_settings (
      user_id, business_name, contact_number, address, logo_data_url, receipt_footer,
      default_rate, default_customer_rate, currency_precision, rounding_mode,
      opening_npr_minor, opening_inr_minor, default_payment_method, created_at, updated_at
    ) VALUES (?, ?, '', '', NULL, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`
  ).run(
    userId,
    "NexaExchange Business",
    "Thank you for your business.",
    DEFAULT_EXCHANGE_RATE,
    DEFAULT_CUSTOMER_RATE,
    DEFAULT_CURRENCY_PRECISION,
    "half-up",
    DEFAULT_PAYMENT_METHOD,
    now,
    now
  );
  return db.prepare("SELECT * FROM business_settings WHERE user_id = ?").get(userId) as unknown as SettingsRow;
}

export function updateBusinessSettings(
  userId: string,
  input: {
    businessName: string;
    contactNumber: string;
    address: string;
    receiptFooter: string;
    logoDataUrl: string | null;
  }
): void {
  const data = businessSettingsSchema.parse(input);
  getDb()
    .prepare(
      `UPDATE business_settings
       SET business_name = ?, contact_number = ?, address = ?, receipt_footer = ?,
           logo_data_url = ?, updated_at = ?
       WHERE user_id = ?`
    )
    .run(
      data.businessName,
      data.contactNumber,
      data.address,
      data.receiptFooter,
      data.logoDataUrl && data.logoDataUrl.length > 0 ? data.logoDataUrl : null,
      nowIso(),
      userId
    );
  logAudit(getDb(), userId, "business_settings", userId, "updated", {
    businessName: data.businessName,
  });
}

export function updateExchangeSettings(
  userId: string,
  input: {
    defaultRate: string;
    defaultCustomerRate: string;
    currencyPrecision: number;
    roundingMode: "half-up" | "down" | "up";
  }
): void {
  const data = exchangeSettingsSchema.parse(input);
  const rate = parseRate(data.defaultRate, "market rate");
  if (!rate.ok) throw new ServiceError(rate.error);
  const customerRate = parseRate(data.defaultCustomerRate, "customer rate");
  if (!customerRate.ok) throw new ServiceError(customerRate.error);
  if (Number(customerRate.value) < Number(rate.value)) {
    throw new ServiceError("Customer rate cannot be lower than the market rate.");
  }

  getDb()
    .prepare(
      `UPDATE business_settings
       SET default_rate = ?, default_customer_rate = ?, currency_precision = ?,
           rounding_mode = ?, updated_at = ?
       WHERE user_id = ?`
    )
    .run(rate.value, customerRate.value, data.currencyPrecision, data.roundingMode, nowIso(), userId);
  logAudit(getDb(), userId, "business_settings", userId, "exchange_defaults_updated", {
    defaultRate: rate.value,
    defaultCustomerRate: customerRate.value,
    currencyPrecision: data.currencyPrecision,
    roundingMode: data.roundingMode,
  });
}

export function updateFinancialSettings(
  userId: string,
  input: { openingNprMinor: number; openingInrMinor: number; defaultPaymentMethod: string }
): void {
  const data = financialSettingsSchema.parse(input);
  const before = getSettingsForUser(userId);
  getDb()
    .prepare(
      `UPDATE business_settings
       SET opening_npr_minor = ?, opening_inr_minor = ?, default_payment_method = ?, updated_at = ?
       WHERE user_id = ?`
    )
    .run(data.openingNprMinor, data.openingInrMinor, data.defaultPaymentMethod, nowIso(), userId);
  logAudit(getDb(), userId, "business_settings", userId, "opening_balances_updated", {
    before: { npr: before.opening_npr_minor, inr: before.opening_inr_minor },
    after: { npr: data.openingNprMinor, inr: data.openingInrMinor },
  });
}

export function updateProfileName(userId: string, name: string): void {
  const trimmed = name.trim();
  if (trimmed.length < 2) throw new ServiceError("Enter your name.");
  if (trimmed.length > 80) throw new ServiceError("Name is too long.");
  getDb().prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ?").run(trimmed, nowIso(), userId);
  logAudit(getDb(), userId, "account", userId, "profile_updated", { name: trimmed });
}

export function removeDemoData(userId: string): { removedTransactions: number } {
  return withTransaction((db) => {
    const countRow = db
      .prepare("SELECT COUNT(*) AS count FROM transactions WHERE user_id = ? AND is_demo = 1")
      .get(userId) as { count: number };
    db.prepare("DELETE FROM transactions WHERE user_id = ? AND is_demo = 1").run(userId);
    db.prepare("DELETE FROM cash_movements WHERE user_id = ? AND is_demo = 1").run(userId);
    db.prepare("DELETE FROM expenses WHERE user_id = ? AND is_demo = 1").run(userId);
    db.prepare("DELETE FROM customers WHERE user_id = ? AND is_demo = 1").run(userId);
    logAudit(db, userId, "system", "demo-data", "removed", { removedTransactions: countRow.count });
    return { removedTransactions: countRow.count };
  });
}
