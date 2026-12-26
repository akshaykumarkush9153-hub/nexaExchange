import type { SettingsRow, TransactionRow } from "@/lib/types";
import type { CommissionMethod, TransactionStatus } from "@/lib/constants";
import { isSupportedCurrency } from "@/lib/currencies";
import { getDb, newId, nowIso, withTransaction, type Db } from "@/lib/db";
import { dateKeyOf } from "@/lib/dates";
import { computePairExchange, convertCurrencyMinor, FinanceError } from "@/lib/finance";
import { parseAmountToMinor, parseGenericRate } from "@/lib/money";
import { logAudit } from "./audit";
import { ServiceError } from "./errors";
import { getPerUsd } from "./rates";

export interface TransactionInput {
  clientRef: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  occurredAt: string;
  fromCurrency?: string;
  toCurrency?: string;
  amountFrom: string;
  rate: string;
  customerRate?: string;
  commissionMethod?: CommissionMethod;
  commissionPercent?: string | null;
  actualPaidAmount: string | null;
  paymentMethod: string;
  notes: string;
  status: TransactionStatus;
}

export interface TransactionComputed {
  fromCurrency: string;
  toCurrency: string;
  nprMinor: number;
  rate: string;
  grossInrMinor: number;
  customerRate: string;
  commissionInrMinor: number;
  finalPayableMinor: number;
  actualPaidMinor: number;
  fromMinor: number;
  toGrossMinor: number;
  toPayableMinor: number;
  toActualPaidMinor: number;
  commissionToMinor: number;
  commissionMethod: CommissionMethod;
  commissionPercent: string | null;
}

const TRACKED_KEYS = [
  "npr_minor",
  "rate",
  "gross_inr_minor",
  "customer_rate",
  "commission_inr_minor",
  "final_payable_minor",
  "actual_paid_minor",
  "commission_method",
  "commission_percent",
  "status",
  "occurred_at",
] as const;

async function nextReceiptNo(db: Db, userId: string, dayKey: string): Promise<string> {
  const prefix = `NX-${dayKey.replaceAll("-", "")}-`;
  const row = await db
    .prepare(
      `SELECT receipt_no FROM transactions
       WHERE user_id = ? AND receipt_no LIKE ?
       ORDER BY receipt_no DESC LIMIT 1`
    )
    .get<{ receipt_no: string }>(userId, `${prefix}%`);
  const lastSeq = row ? Number(row.receipt_no.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;
}

async function nextTransactionId(db: Db, dayKey: string): Promise<string> {
  const prefix = `TXN-${dayKey.replaceAll("-", "")}-`;
  // transactions.id is a global primary key, so the daily sequence must count
  // every owner's rows, not just the current user's.
  const row = await db
    .prepare(
      `SELECT id FROM transactions
       WHERE id LIKE ?
       ORDER BY id DESC LIMIT 1`
    )
    .get<{ id: string }>(`${prefix}%`);
  const lastSeq = row ? Number(row.id.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;
}

export function resolveCurrencyPair(fromRaw?: string, toRaw?: string): { from: string; to: string } {
  const from = (fromRaw || "NPR").toUpperCase();
  const to = (toRaw || "INR").toUpperCase();
  if (!isSupportedCurrency(from) || !isSupportedCurrency(to)) {
    throw new ServiceError("That currency is not supported.");
  }
  if (from === to) throw new ServiceError("Source and target currencies must be different.");
  return { from, to };
}

export function computeTransaction(
  input: Pick<
    TransactionInput,
    "amountFrom" | "rate" | "customerRate" | "actualPaidAmount" | "status"
  > & {
    fromCurrency?: string;
    toCurrency?: string;
    commissionMethod?: CommissionMethod;
    commissionPercent?: string | null;
  },
  settings: Pick<SettingsRow, "rounding_mode">,
  perUsd: Record<string, number> = {}
): TransactionComputed {
  const { from, to } = resolveCurrencyPair(input.fromCurrency, input.toCurrency);
  const amount = parseAmountToMinor(input.amountFrom, 2);
  if (!amount.ok) throw new ServiceError(amount.error);
  const rate = parseGenericRate(input.rate, "market rate");
  if (!rate.ok) throw new ServiceError(rate.error);
  const method: CommissionMethod = input.commissionMethod ?? "batta";

  let customerRateValue: string | undefined;
  let commissionPercentValue: string | null = null;
  if (method === "percentage") {
    const pct = parseGenericRate(input.commissionPercent ?? "", "commission percentage");
    if (!pct.ok) throw new ServiceError(pct.error);
    commissionPercentValue = pct.value;
  } else {
    const customerRate = parseGenericRate(input.customerRate ?? "", "customer rate");
    if (!customerRate.ok) throw new ServiceError(customerRate.error);
    customerRateValue = customerRate.value;
  }

  let result;
  try {
    result = computePairExchange({
      amountFromMinor: amount.value,
      marketRate: rate.value,
      customerRate: customerRateValue,
      commissionMethod: method,
      commissionPercent: commissionPercentValue ?? undefined,
      rateMode: from === "INR" && to === "NPR" ? "multiply" : "divide",
      rounding: settings.rounding_mode,
    });
  } catch (error) {
    if (error instanceof FinanceError) throw new ServiceError(error.message);
    throw error;
  }

  let toActualPaidMinor = result.payableToMinor;
  if (input.actualPaidAmount && input.actualPaidAmount.trim() !== "") {
    const paid = parseAmountToMinor(input.actualPaidAmount, 2);
    if (!paid.ok) throw new ServiceError(`Actual amount paid: ${paid.error}`);
    toActualPaidMinor = paid.value;
  }

  const legacyPair = from === "NPR" && to === "INR";
  let nprMinor: number;
  let grossInrMinor: number;
  let commissionInrMinor: number;
  let finalPayableMinor: number;
  let actualPaidMinor: number;

  if (legacyPair) {
    nprMinor = result.amountFromMinor;
    grossInrMinor = result.grossToMinor;
    commissionInrMinor = result.commissionToMinor;
    finalPayableMinor = result.payableToMinor;
    actualPaidMinor = toActualPaidMinor;
  } else {
    const toInr = (minorTo: number): number => {
      if (to === "INR") return minorTo;
      const converted = convertCurrencyMinor(minorTo, to, "INR", perUsd, settings.rounding_mode);
      if (converted === null) {
        throw new ServiceError(
          "Market reference rates are needed to value this currency pair. Open Global Exchange Rates, refresh the rates and try again."
        );
      }
      return converted;
    };
    nprMinor = from === "NPR" ? result.amountFromMinor : 0;
    grossInrMinor = toInr(result.grossToMinor);
    commissionInrMinor = toInr(result.commissionToMinor);
    finalPayableMinor = toInr(result.payableToMinor);
    actualPaidMinor = toInr(toActualPaidMinor);
  }

  return {
    fromCurrency: from,
    toCurrency: to,
    nprMinor,
    rate: result.marketRate,
    grossInrMinor,
    customerRate: result.customerRate,
    commissionInrMinor,
    finalPayableMinor,
    actualPaidMinor,
    fromMinor: result.amountFromMinor,
    toGrossMinor: result.grossToMinor,
    toPayableMinor: result.payableToMinor,
    toActualPaidMinor,
    commissionToMinor: result.commissionToMinor,
    commissionMethod: result.commissionMethod,
    commissionPercent: result.commissionPercent,
  };
}

async function applyCashMovements(
  db: Db,
  userId: string,
  txn: Pick<TransactionRow, "id" | "status" | "occurred_at" | "day_key"> & {
    npr_minor: number;
    actual_paid_minor: number;
    from_currency?: string | null;
    to_currency?: string | null;
    from_minor?: number | null;
    to_actual_paid_minor?: number | null;
  }
): Promise<void> {
  await db.prepare("DELETE FROM cash_movements WHERE transaction_id = ?").run(txn.id);
  if (txn.status !== "completed") return;
  const now = nowIso();
  const insert = db.prepare(
    `INSERT INTO cash_movements (
      id, user_id, currency, direction, amount_minor, source, transaction_id,
      reason, notes, occurred_at, day_key, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, 'transaction', ?, ?, '', ?, ?, 0, ?)`
  );
  const from = txn.from_currency ?? "NPR";
  const to = txn.to_currency ?? "INR";
  const fromMinor = txn.from_minor ?? txn.npr_minor;
  const toPaid = txn.to_actual_paid_minor ?? txn.actual_paid_minor;

  // Every supported currency has a cash ledger; a completed exchange moves the
  // amount received into the source currency account and the paid amount out of
  // the target currency account.
  if (fromMinor > 0) {
    await insert.run(
      newId("cm"),
      userId,
      from,
      "in",
      fromMinor,
      txn.id,
      `${from} received — exchange`,
      txn.occurred_at,
      txn.day_key,
      now
    );
  }
  if (toPaid > 0) {
    await insert.run(
      newId("cm"),
      userId,
      to,
      "out",
      toPaid,
      txn.id,
      `${to} paid to customer`,
      txn.occurred_at,
      txn.day_key,
      now
    );
  }
}

async function resolveCustomer(
  db: Db,
  userId: string,
  customerId: string | null,
  fallbackName: string,
  fallbackPhone: string
): Promise<{ customerId: string | null; customerName: string; customerPhone: string }> {
  let name = fallbackName.trim();
  let phone = fallbackPhone.trim();
  if (!customerId) return { customerId: null, customerName: name, customerPhone: phone };
  const customer = await db
    .prepare("SELECT id, name, phone FROM customers WHERE id = ? AND user_id = ?")
    .get<{ id: string; name: string; phone: string }>(customerId, userId);
  if (!customer) throw new ServiceError("Selected customer was not found.");
  if (!name) name = customer.name;
  if (!phone) phone = customer.phone;
  return { customerId: customer.id, customerName: name, customerPhone: phone };
}

export async function createTransaction(
  userId: string,
  input: TransactionInput,
  settings: SettingsRow
): Promise<TransactionRow> {
  const pair = resolveCurrencyPair(input.fromCurrency, input.toCurrency);
  const perUsd =
    pair.from === "NPR" && pair.to === "INR"
      ? {}
      : await getPerUsd(true);
  const computed = computeTransaction(input, settings, perUsd);
  const occurred = new Date(input.occurredAt);
  if (Number.isNaN(occurred.getTime())) throw new ServiceError("Invalid transaction date.");
  if (occurred.getTime() > Date.now() + 5 * 60_000) {
    throw new ServiceError("Transaction date cannot be in the future.");
  }
  const dayKey = dateKeyOf(occurred);

  return withTransaction(async (db) => {
    // Serialize daily ID and receipt generation across all serverless instances.
    await db
      .prepare("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))")
      .get(`nexa-txn:${dayKey}`);

    const existing = await db
      .prepare("SELECT id FROM transactions WHERE user_id = ? AND client_ref = ?")
      .get<{ id: string }>(userId, input.clientRef);
    if (existing) {
      throw new ServiceError("This transaction was already submitted. Open the existing record instead.");
    }

    const customer = await resolveCustomer(
      db,
      userId,
      input.customerId,
      input.customerName,
      input.customerPhone
    );
    const txId = await nextTransactionId(db, dayKey);
    const receiptNo = await nextReceiptNo(db, userId, dayKey);
    const now = nowIso();

    await db
      .prepare(
        `INSERT INTO transactions (
          id, user_id, client_ref, customer_id, customer_name, customer_phone,
          occurred_at, day_key, month_key, npr_minor, rate, gross_inr_minor, customer_rate,
          commission_inr_minor, final_payable_minor, actual_paid_minor, payment_method, notes,
          status, receipt_no, is_demo, created_at, updated_at,
          from_currency, to_currency, from_minor, to_gross_minor, to_actual_paid_minor,
          commission_to_minor, market_rate, business_rate, commission_method, commission_percent
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?,
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        txId,
        userId,
        input.clientRef,
        customer.customerId,
        customer.customerName,
        customer.customerPhone,
        occurred.toISOString(),
        dayKey,
        dayKey.slice(0, 7),
        computed.nprMinor,
        computed.rate,
        computed.grossInrMinor,
        computed.customerRate,
        computed.commissionInrMinor,
        computed.finalPayableMinor,
        computed.actualPaidMinor,
        input.paymentMethod,
        input.notes.trim(),
        input.status,
        receiptNo,
        now,
        now,
        computed.fromCurrency,
        computed.toCurrency,
        computed.fromMinor,
        computed.toGrossMinor,
        computed.toActualPaidMinor,
        computed.commissionToMinor,
        computed.rate,
        computed.customerRate,
        computed.commissionMethod,
        computed.commissionPercent
      );

    const created = (await db
      .prepare("SELECT * FROM transactions WHERE id = ?")
      .get<TransactionRow>(txId)) as TransactionRow;
    await applyCashMovements(db, userId, created);

    await logAudit(db, userId, "transaction", txId, "created", {
      receiptNo,
      pair: `${computed.fromCurrency}->${computed.toCurrency}`,
      fromMinor: computed.fromMinor,
      rate: computed.rate,
      customerRate: computed.customerRate,
      toPayableMinor: computed.toPayableMinor,
      commissionInrMinor: computed.commissionInrMinor,
      actualPaidMinor: computed.actualPaidMinor,
      status: input.status,
      commissionMethod: computed.commissionMethod,
      commissionPercent: computed.commissionPercent,
    });

    return created;
  });
}

export async function updateTransaction(
  userId: string,
  transactionId: string,
  input: TransactionInput,
  settings: SettingsRow
): Promise<TransactionRow> {
  const pair = resolveCurrencyPair(input.fromCurrency, input.toCurrency);
  const perUsd =
    pair.from === "NPR" && pair.to === "INR"
      ? {}
      : await getPerUsd(true);
  const computed = computeTransaction(input, settings, perUsd);
  const occurred = new Date(input.occurredAt);
  if (Number.isNaN(occurred.getTime())) throw new ServiceError("Invalid transaction date.");
  if (occurred.getTime() > Date.now() + 5 * 60_000) {
    throw new ServiceError("Transaction date cannot be in the future.");
  }
  const dayKey = dateKeyOf(occurred);

  return withTransaction(async (db) => {
    const before = await db
      .prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ?")
      .get<TransactionRow>(transactionId, userId);
    if (!before) throw new ServiceError("Transaction not found.");
    if (before.status === "cancelled" && input.status === "completed") {
      throw new ServiceError("Re-open a cancelled exchange by creating a new transaction instead.");
    }

    const customer = await resolveCustomer(
      db,
      userId,
      input.customerId,
      input.customerName,
      input.customerPhone
    );

    const duplicate = await db
      .prepare("SELECT id FROM transactions WHERE user_id = ? AND client_ref = ? AND id <> ?")
      .get<{ id: string }>(userId, input.clientRef, transactionId);
    if (duplicate) throw new ServiceError("Duplicate submission detected.");

    await db
      .prepare(
        `UPDATE transactions SET
          client_ref = ?, customer_id = ?, customer_name = ?, customer_phone = ?,
          occurred_at = ?, day_key = ?, month_key = ?, npr_minor = ?, rate = ?,
          gross_inr_minor = ?, customer_rate = ?, commission_inr_minor = ?,
          final_payable_minor = ?, actual_paid_minor = ?, payment_method = ?, notes = ?,
          status = ?, updated_at = ?,
          from_currency = ?, to_currency = ?, from_minor = ?, to_gross_minor = ?,
          to_actual_paid_minor = ?, commission_to_minor = ?, market_rate = ?, business_rate = ?,
          commission_method = ?, commission_percent = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        input.clientRef,
        customer.customerId,
        customer.customerName,
        customer.customerPhone,
        occurred.toISOString(),
        dayKey,
        dayKey.slice(0, 7),
        computed.nprMinor,
        computed.rate,
        computed.grossInrMinor,
        computed.customerRate,
        computed.commissionInrMinor,
        computed.finalPayableMinor,
        computed.actualPaidMinor,
        input.paymentMethod,
        input.notes.trim(),
        input.status,
        nowIso(),
        computed.fromCurrency,
        computed.toCurrency,
        computed.fromMinor,
        computed.toGrossMinor,
        computed.toActualPaidMinor,
        computed.commissionToMinor,
        computed.rate,
        computed.customerRate,
        computed.commissionMethod,
        computed.commissionPercent,
        transactionId,
        userId
      );

    const after = (await db
      .prepare("SELECT * FROM transactions WHERE id = ?")
      .get<TransactionRow>(transactionId)) as TransactionRow;
    await applyCashMovements(db, userId, after);

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of TRACKED_KEYS) {
      if (before[key] !== after[key]) changes[key] = { from: before[key], to: after[key] };
    }
    if (before.customer_name !== after.customer_name || before.customer_id !== after.customer_id) {
      changes.customer = { from: before.customer_name, to: after.customer_name };
    }
    await logAudit(db, userId, "transaction", transactionId, "updated", {
      receiptNo: after.receipt_no,
      changes,
    });

    return after;
  });
}

export async function deleteTransaction(userId: string, transactionId: string): Promise<void> {
  await withTransaction(async (db) => {
    const txn = await db
      .prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ?")
      .get<TransactionRow>(transactionId, userId);
    if (!txn) throw new ServiceError("Transaction not found.");
    await db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?").run(transactionId, userId);
    await logAudit(db, userId, "transaction", transactionId, "deleted", {
      receiptNo: txn.receipt_no,
      occurredAt: txn.occurred_at,
      nprMinor: txn.npr_minor,
      actualPaidMinor: txn.actual_paid_minor,
      status: txn.status,
    });
  });
}

export async function getTransaction(
  userId: string,
  transactionId: string
): Promise<TransactionRow | undefined> {
  return getDb()
    .prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ?")
    .get<TransactionRow>(transactionId, userId);
}

export type TransactionSort =
  | "date-desc"
  | "date-asc"
  | "amount-desc"
  | "amount-asc"
  | "profit-desc"
  | "profit-asc";

const SORT_SQL: Record<TransactionSort, string> = {
  "date-desc": "occurred_at DESC, created_at DESC",
  "date-asc": "occurred_at ASC, created_at ASC",
  "amount-desc": "npr_minor DESC",
  "amount-asc": "npr_minor ASC",
  "profit-desc": "commission_inr_minor DESC",
  "profit-asc": "commission_inr_minor ASC",
};

export interface TransactionFilters {
  search?: string;
  status?: TransactionStatus | "all";
  currency?: string;
  fromKey?: string;
  toKey?: string;
  sort?: TransactionSort;
  page?: number;
  pageSize?: number;
}

export async function listTransactions(
  userId: string,
  filters: TransactionFilters = {}
): Promise<{ rows: TransactionRow[]; total: number }> {
  const db = getDb();
  const clauses: string[] = ["user_id = ?"];
  const params: (string | number)[] = [userId];

  const term = filters.search?.trim();
  if (term) {
    clauses.push(
      "(id ILIKE ? OR receipt_no ILIKE ? OR customer_name ILIKE ? OR customer_phone ILIKE ?)"
    );
    const like = `%${term}%`;
    params.push(like, like, like, like);
  }
  if (filters.status && filters.status !== "all") {
    clauses.push("status = ?");
    params.push(filters.status);
  }
  if (filters.currency && filters.currency !== "all") {
    clauses.push("(from_currency = ? OR to_currency = ?)");
    params.push(filters.currency, filters.currency);
  }
  if (filters.fromKey) {
    clauses.push("day_key >= ?");
    params.push(filters.fromKey);
  }
  if (filters.toKey) {
    clauses.push("day_key <= ?");
    params.push(filters.toKey);
  }

  const where = clauses.join(" AND ");
  const pageSize = Math.min(Math.max(filters.pageSize ?? 25, 1), 1000);
  const page = Math.max(filters.page ?? 1, 1);
  const order = SORT_SQL[filters.sort ?? "date-desc"] ?? SORT_SQL["date-desc"];

  const totalRow = await db
    .prepare(`SELECT COUNT(*) AS count FROM transactions WHERE ${where}`)
    .get<{ count: number }>(...params);
  const total = totalRow?.count ?? 0;

  const rows = await db
    .prepare(`SELECT * FROM transactions WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all<TransactionRow>(...params, pageSize, (page - 1) * pageSize);

  return { rows, total };
}

export async function getTransactionCashMovements(
  userId: string,
  transactionId: string
): Promise<import("@/lib/types").CashMovementRow[]> {
  return getDb()
    .prepare(
      `SELECT * FROM cash_movements WHERE user_id = ? AND transaction_id = ? ORDER BY currency ASC`
    )
    .all(userId, transactionId);
}
