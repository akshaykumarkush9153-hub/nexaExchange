import {
  DEFAULT_COMMISSION_METHOD,
  DEFAULT_COMMISSION_PERCENT,
  DEFAULT_CURRENCY_PRECISION,
  DEFAULT_CUSTOMER_RATE,
  DEFAULT_EXCHANGE_RATE,
  DEFAULT_PAYMENT_METHOD,
  type CommissionMethod,
} from "@/lib/constants";
import { isSupportedCurrency } from "@/lib/currencies";
import { getDb, nowIso, withTransaction, type Db } from "@/lib/db";
import { parseRate } from "@/lib/money";
import type { SettingsRow } from "@/lib/types";
import {
  businessSettingsSchema,
  closingSettingsSchema,
  exchangeSettingsSchema,
  financialSettingsSchema,
  notificationPreferencesSchema,
} from "@/lib/validation";
import { logAudit } from "./audit";
import { ServiceError } from "./errors";
import { recordNprInrRateFromSettings } from "./rates";

export interface NotificationPreferences {
  rateChanges: boolean;
  staleRates: boolean;
  cashDifferences: boolean;
  pendingTransactions: boolean;
  incompleteClosing: boolean;
  failedBackups: boolean;
  incompletePayments: boolean;
  customRateChanges: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  rateChanges: true,
  staleRates: true,
  cashDifferences: true,
  pendingTransactions: true,
  incompleteClosing: true,
  failedBackups: true,
  incompletePayments: true,
  customRateChanges: true,
};

export function parseNotificationPreferences(raw: string | null | undefined): NotificationPreferences {
  if (!raw) return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  try {
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      rateChanges: parsed.rateChanges !== false,
      staleRates: parsed.staleRates !== false,
      cashDifferences: parsed.cashDifferences !== false,
      pendingTransactions: parsed.pendingTransactions !== false,
      incompleteClosing: parsed.incompleteClosing !== false,
      failedBackups: parsed.failedBackups !== false,
      incompletePayments: parsed.incompletePayments !== false,
      customRateChanges: parsed.customRateChanges !== false,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
}

export function parseFavouriteCurrencies(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((code) => code.trim().toUpperCase())
    .filter((code) => code.length === 3 && isSupportedCurrency(code));
}

export async function getSettingsForUser(userId: string): Promise<SettingsRow> {
  const db = getDb();
  const existing = await db
    .prepare("SELECT * FROM business_settings WHERE user_id = ?")
    .get<SettingsRow>(userId);
  if (existing) return existing;

  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO business_settings (
        user_id, business_name, contact_number, address, logo_data_url, receipt_footer,
        default_rate, default_customer_rate, currency_precision, rounding_mode,
        opening_npr_minor, opening_inr_minor, default_payment_method, created_at, updated_at
      ) VALUES (?, ?, '', '', NULL, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)
      ON CONFLICT (user_id) DO NOTHING`
    )
    .run(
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
  return (await db
    .prepare("SELECT * FROM business_settings WHERE user_id = ?")
    .get<SettingsRow>(userId)) as SettingsRow;
}

/** Creates the settings row inside an existing transaction. */
export async function ensureSettingsInTransaction(db: Db, userId: string): Promise<void> {
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO business_settings (
        user_id, business_name, contact_number, address, logo_data_url, receipt_footer,
        default_rate, default_customer_rate, currency_precision, rounding_mode,
        opening_npr_minor, opening_inr_minor, default_payment_method, created_at, updated_at
      ) VALUES (?, ?, '', '', NULL, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)
      ON CONFLICT (user_id) DO NOTHING`
    )
    .run(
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
}

export async function updateBusinessSettings(
  userId: string,
  input: {
    businessName: string;
    contactNumber: string;
    address: string;
    receiptFooter: string;
    logoDataUrl: string | null;
  }
): Promise<void> {
  const data = businessSettingsSchema.parse(input);
  const db = getDb();
  await db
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
  await logAudit(db, userId, "business_settings", userId, "updated", {
    businessName: data.businessName,
  });
}

export async function updateExchangeSettings(
  userId: string,
  input: {
    defaultRate: string;
    defaultCustomerRate: string;
    currencyPrecision: number;
    roundingMode: "half-up" | "down" | "up";
    defaultCommissionMethod?: CommissionMethod;
    defaultCommissionPercent?: string;
    favouriteCurrencies?: string[];
  }
): Promise<void> {
  const data = exchangeSettingsSchema.parse({
    defaultCommissionMethod: DEFAULT_COMMISSION_METHOD,
    defaultCommissionPercent: DEFAULT_COMMISSION_PERCENT,
    favouriteCurrencies: [],
    ...input,
  });
  const rate = parseRate(data.defaultRate, "market rate");
  if (!rate.ok) throw new ServiceError(rate.error);
  const customerRate = parseRate(data.defaultCustomerRate, "customer rate");
  if (!customerRate.ok) throw new ServiceError(customerRate.error);
  if (Number(customerRate.value) < Number(rate.value)) {
    throw new ServiceError("Customer rate cannot be lower than the market rate.");
  }
  const favourites = Array.from(new Set(data.favouriteCurrencies.map((code) => code.toUpperCase())));

  const db = getDb();
  await db
    .prepare(
      `UPDATE business_settings
       SET default_rate = ?, default_customer_rate = ?, currency_precision = ?,
           rounding_mode = ?, default_commission_method = ?, default_commission_percent = ?,
           favourite_currencies = ?, updated_at = ?
       WHERE user_id = ?`
    )
    .run(
      rate.value,
      customerRate.value,
      data.currencyPrecision,
      data.roundingMode,
      data.defaultCommissionMethod,
      data.defaultCommissionPercent,
      favourites.join(","),
      nowIso(),
      userId
    );
  const userName =
    (await db.prepare("SELECT name FROM users WHERE id = ?").get<{ name: string }>(userId))?.name ?? "";
  await withTransaction(async (tx) => {
    await recordNprInrRateFromSettings(tx, userId, userName, rate.value, customerRate.value);
  });
  await logAudit(db, userId, "business_settings", userId, "exchange_defaults_updated", {
    defaultRate: rate.value,
    defaultCustomerRate: customerRate.value,
    currencyPrecision: data.currencyPrecision,
    roundingMode: data.roundingMode,
    defaultCommissionMethod: data.defaultCommissionMethod,
    defaultCommissionPercent: data.defaultCommissionPercent,
    favouriteCurrencies: favourites,
  });
}

export async function updateFinancialSettings(
  userId: string,
  input: { openingNprMinor: number; openingInrMinor: number; defaultPaymentMethod: string }
): Promise<void> {
  const data = financialSettingsSchema.parse(input);
  const before = await getSettingsForUser(userId);
  const db = getDb();
  await db
    .prepare(
      `UPDATE business_settings
       SET opening_npr_minor = ?, opening_inr_minor = ?, default_payment_method = ?, updated_at = ?
       WHERE user_id = ?`
    )
    .run(data.openingNprMinor, data.openingInrMinor, data.defaultPaymentMethod, nowIso(), userId);
  // Keep the generic cash ledger in sync for the home currencies.
  await withTransaction(async (tx) => {
    const now = nowIso();
    for (const [currency, opening] of [
      ["NPR", data.openingNprMinor],
      ["INR", data.openingInrMinor],
    ] as const) {
      await tx
        .prepare(
          `INSERT INTO cash_accounts (user_id, currency, opening_minor, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (user_id, currency) DO UPDATE SET opening_minor = EXCLUDED.opening_minor, updated_at = EXCLUDED.updated_at`
        )
        .run(userId, currency, opening, now, now);
    }
  });
  await logAudit(db, userId, "business_settings", userId, "opening_balances_updated", {
    before: { npr: before.opening_npr_minor, inr: before.opening_inr_minor },
    after: { npr: data.openingNprMinor, inr: data.openingInrMinor },
  });
}

export async function setCashAccountOpening(
  userId: string,
  currencyRaw: string,
  openingMinor: number
): Promise<void> {
  const currency = currencyRaw.trim().toUpperCase();
  if (!isSupportedCurrency(currency)) throw new ServiceError("That currency is not supported.");
  if (!Number.isSafeInteger(openingMinor) || openingMinor < 0) {
    throw new ServiceError("Opening balance must be zero or greater.");
  }
  if (currency === "NPR" || currency === "INR") {
    throw new ServiceError("Set NPR and INR opening balances in Financial settings.");
  }
  const db = getDb();
  const before = await db
    .prepare("SELECT opening_minor FROM cash_accounts WHERE user_id = ? AND currency = ?")
    .get<{ opening_minor: number }>(userId, currency);
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO cash_accounts (user_id, currency, opening_minor, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (user_id, currency) DO UPDATE SET opening_minor = EXCLUDED.opening_minor, updated_at = EXCLUDED.updated_at`
    )
    .run(userId, currency, openingMinor, now, now);
  await logAudit(db, userId, "cash_account", currency, "opening_balance_updated", {
    before: before?.opening_minor ?? 0,
    after: openingMinor,
  });
}

export async function updateClosingSettings(
  userId: string,
  input: { requireActualCash: boolean }
): Promise<void> {
  const data = closingSettingsSchema.parse(input);
  const db = getDb();
  await db
    .prepare("UPDATE business_settings SET closing_require_actual = ?, updated_at = ? WHERE user_id = ?")
    .run(data.requireActualCash ? 1 : 0, nowIso(), userId);
  await logAudit(db, userId, "business_settings", userId, "closing_settings_updated", data);
}

export async function updateNotificationPreferences(
  userId: string,
  input: Partial<NotificationPreferences>
): Promise<NotificationPreferences> {
  const current = parseNotificationPreferences(
    (await getSettingsForUser(userId)).notification_preferences
  );
  const data = notificationPreferencesSchema.parse({ ...current, ...input });
  const db = getDb();
  await db
    .prepare("UPDATE business_settings SET notification_preferences = ?, updated_at = ? WHERE user_id = ?")
    .run(JSON.stringify(data), nowIso(), userId);
  await logAudit(db, userId, "business_settings", userId, "notification_preferences_updated", data);
  return data;
}

export async function updateProfileName(userId: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (trimmed.length < 2) throw new ServiceError("Enter your name.");
  if (trimmed.length > 80) throw new ServiceError("Name is too long.");
  const db = getDb();
  await db.prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ?").run(trimmed, nowIso(), userId);
  await logAudit(db, userId, "account", userId, "profile_updated", { name: trimmed });
}

export async function removeDemoData(userId: string): Promise<{ removedTransactions: number }> {
  return withTransaction(async (db) => {
    const countRow = await db
      .prepare("SELECT COUNT(*) AS count FROM transactions WHERE user_id = ? AND is_demo = 1")
      .get<{ count: number }>(userId);
    await db.prepare("DELETE FROM transactions WHERE user_id = ? AND is_demo = 1").run(userId);
    await db.prepare("DELETE FROM cash_movements WHERE user_id = ? AND is_demo = 1").run(userId);
    await db.prepare("DELETE FROM expenses WHERE user_id = ? AND is_demo = 1").run(userId);
    await db.prepare("DELETE FROM customers WHERE user_id = ? AND is_demo = 1").run(userId);
    await logAudit(db, userId, "system", "demo-data", "removed", {
      removedTransactions: countRow?.count ?? 0,
    });
    return { removedTransactions: countRow?.count ?? 0 };
  });
}
