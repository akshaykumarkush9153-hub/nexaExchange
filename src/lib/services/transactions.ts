import type { DatabaseSync } from "node:sqlite";
import type { SettingsRow, TransactionRow } from "@/lib/types";
import type { TransactionStatus } from "@/lib/constants";
import { getDb, newId, nowIso, withTransaction } from "@/lib/db";
import { dateKeyOf } from "@/lib/dates";
import { computeExchange, FinanceError } from "@/lib/finance";
import { parseAmountToMinor, parseRate } from "@/lib/money";
import { logAudit } from "./audit";
import { ServiceError } from "./errors";

export interface TransactionInput {
  clientRef: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  occurredAt: string;
  nprAmount: string;
  rate: string;
  customerRate: string;
  actualPaidAmount: string | null;
  paymentMethod: string;
  notes: string;
  status: TransactionStatus;
}

export interface TransactionComputed {
  nprMinor: number;
  rate: string;
  grossInrMinor: number;
  customerRate: string;
  commissionInrMinor: number;
  finalPayableMinor: number;
  actualPaidMinor: number;
}

const TRACKED_KEYS = [
  "npr_minor",
  "rate",
  "gross_inr_minor",
  "customer_rate",
  "commission_inr_minor",
  "final_payable_minor",
  "actual_paid_minor",
  "status",
  "occurred_at",
] as const;

function nextReceiptNo(db: DatabaseSync, userId: string, dayKey: string): string {
  const prefix = `NX-${dayKey.replaceAll("-", "")}-`;
  const row = db
    .prepare(
      `SELECT receipt_no FROM transactions
       WHERE user_id = ? AND receipt_no LIKE ?
       ORDER BY receipt_no DESC LIMIT 1`
    )
    .get(userId, `${prefix}%`) as { receipt_no: string } | undefined;
  const lastSeq = row ? Number(row.receipt_no.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;
}

function nextTransactionId(db: DatabaseSync, dayKey: string): string {
  const prefix = `TXN-${dayKey.replaceAll("-", "")}-`;
  // transactions.id is a global primary key, so the daily sequence must count
  // every owner's rows, not just the current user's.
  const row = db
    .prepare(
      `SELECT id FROM transactions
       WHERE id LIKE ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(`${prefix}%`) as { id: string } | undefined;
  const lastSeq = row ? Number(row.id.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;
}

export function computeTransaction(
  input: Pick<TransactionInput, "nprAmount" | "rate" | "customerRate" | "actualPaidAmount" | "status">,
  settings: Pick<SettingsRow, "rounding_mode">
): TransactionComputed {
  const npr = parseAmountToMinor(input.nprAmount, 2);
  if (!npr.ok) throw new ServiceError(npr.error);
  const rate = parseRate(input.rate, "exchange rate");
  if (!rate.ok) throw new ServiceError(rate.error);
  const customerRate = parseRate(input.customerRate, "customer rate");
  if (!customerRate.ok) throw new ServiceError(customerRate.error);

  let result;
  try {
    result = computeExchange({
      nprMinor: npr.value,
      rate: rate.value,
      customerRate: customerRate.value,
      rounding: settings.rounding_mode,
    });
  } catch (error) {
    if (error instanceof FinanceError) throw new ServiceError(error.message);
    throw error;
  }

  let actualPaidMinor = result.payableInrMinor;
  if (input.actualPaidAmount && input.actualPaidAmount.trim() !== "") {
    const paid = parseAmountToMinor(input.actualPaidAmount, 2);
    if (!paid.ok) throw new ServiceError(`Actual INR paid: ${paid.error}`);
    actualPaidMinor = paid.value;
  }

  return {
    nprMinor: result.nprMinor,
    rate: result.rate,
    grossInrMinor: result.grossInrMinor,
    customerRate: result.customerRate,
    commissionInrMinor: result.commissionInrMinor,
    finalPayableMinor: result.payableInrMinor,
    actualPaidMinor,
  };
}

function applyCashMovements(
  db: DatabaseSync,
  userId: string,
  txn: Pick<TransactionRow, "id" | "status" | "npr_minor" | "actual_paid_minor" | "occurred_at" | "day_key">
): void {
  db.prepare("DELETE FROM cash_movements WHERE transaction_id = ?").run(txn.id);
  if (txn.status !== "completed") return;
  const now = nowIso();
  const insert = db.prepare(
    `INSERT INTO cash_movements (
      id, user_id, currency, direction, amount_minor, source, transaction_id,
      reason, notes, occurred_at, day_key, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, 'transaction', ?, ?, '', ?, ?, 0, ?)`
  );
  insert.run(
    newId("cm"),
    userId,
    "NPR",
    "in",
    txn.npr_minor,
    txn.id,
    "NPR received — exchange",
    txn.occurred_at,
    txn.day_key,
    now
  );
  if (txn.actual_paid_minor > 0) {
    insert.run(
      newId("cm"),
      userId,
      "INR",
      "out",
      txn.actual_paid_minor,
      txn.id,
      "INR paid to customer",
      txn.occurred_at,
      txn.day_key,
      now
    );
  }
}

function resolveCustomer(
  db: DatabaseSync,
  userId: string,
  customerId: string | null,
  fallbackName: string,
  fallbackPhone: string
): { customerId: string | null; customerName: string; customerPhone: string } {
  let name = fallbackName.trim();
  let phone = fallbackPhone.trim();
  if (!customerId) return { customerId: null, customerName: name, customerPhone: phone };
  const customer = db
    .prepare("SELECT id, name, phone FROM customers WHERE id = ? AND user_id = ?")
    .get(customerId, userId) as { id: string; name: string; phone: string } | undefined;
  if (!customer) throw new ServiceError("Selected customer was not found.");
  if (!name) name = customer.name;
  if (!phone) phone = customer.phone;
  return { customerId: customer.id, customerName: name, customerPhone: phone };
}

export function createTransaction(
  userId: string,
  input: TransactionInput,
  settings: SettingsRow
): TransactionRow {
  const computed = computeTransaction(input, settings);
  const occurred = new Date(input.occurredAt);
  if (Number.isNaN(occurred.getTime())) throw new ServiceError("Invalid transaction date.");
  if (occurred.getTime() > Date.now() + 5 * 60_000) {
    throw new ServiceError("Transaction date cannot be in the future.");
  }
  const dayKey = dateKeyOf(occurred);

  return withTransaction((db) => {
    const existing = db
      .prepare("SELECT id FROM transactions WHERE user_id = ? AND client_ref = ?")
      .get(userId, input.clientRef) as { id: string } | undefined;
    if (existing) {
      throw new ServiceError("This transaction was already submitted. Open the existing record instead.");
    }

    const customer = resolveCustomer(
      db,
      userId,
      input.customerId,
      input.customerName,
      input.customerPhone
    );
    const txId = nextTransactionId(db, dayKey);
    const receiptNo = nextReceiptNo(db, userId, dayKey);
    const now = nowIso();

    db.prepare(
      `INSERT INTO transactions (
        id, user_id, client_ref, customer_id, customer_name, customer_phone,
        occurred_at, day_key, month_key, npr_minor, rate, gross_inr_minor, customer_rate,
        commission_inr_minor, final_payable_minor, actual_paid_minor, payment_method, notes,
        status, receipt_no, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(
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
      now
    );

    const created = db
      .prepare("SELECT * FROM transactions WHERE id = ?")
      .get(txId) as unknown as TransactionRow;
    applyCashMovements(db, userId, created);

    logAudit(db, userId, "transaction", txId, "created", {
      receiptNo,
      nprMinor: computed.nprMinor,
      rate: computed.rate,
      customerRate: computed.customerRate,
      commissionInrMinor: computed.commissionInrMinor,
      actualPaidMinor: computed.actualPaidMinor,
      status: input.status,
    });

    return created;
  });
}

export function updateTransaction(
  userId: string,
  transactionId: string,
  input: TransactionInput,
  settings: SettingsRow
): TransactionRow {
  const computed = computeTransaction(input, settings);
  const occurred = new Date(input.occurredAt);
  if (Number.isNaN(occurred.getTime())) throw new ServiceError("Invalid transaction date.");
  if (occurred.getTime() > Date.now() + 5 * 60_000) {
    throw new ServiceError("Transaction date cannot be in the future.");
  }
  const dayKey = dateKeyOf(occurred);

  return withTransaction((db) => {
    const before = db
      .prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ?")
      .get(transactionId, userId) as TransactionRow | undefined;
    if (!before) throw new ServiceError("Transaction not found.");
    if (before.status === "cancelled" && input.status === "completed") {
      throw new ServiceError("Re-open a cancelled exchange by creating a new transaction instead.");
    }

    const customer = resolveCustomer(
      db,
      userId,
      input.customerId,
      input.customerName,
      input.customerPhone
    );

    const duplicate = db
      .prepare("SELECT id FROM transactions WHERE user_id = ? AND client_ref = ? AND id <> ?")
      .get(userId, input.clientRef, transactionId) as { id: string } | undefined;
    if (duplicate) throw new ServiceError("Duplicate submission detected.");

    db.prepare(
      `UPDATE transactions SET
        client_ref = ?, customer_id = ?, customer_name = ?, customer_phone = ?,
        occurred_at = ?, day_key = ?, month_key = ?, npr_minor = ?, rate = ?,
        gross_inr_minor = ?, customer_rate = ?, commission_inr_minor = ?,
        final_payable_minor = ?, actual_paid_minor = ?, payment_method = ?, notes = ?,
        status = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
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
      transactionId,
      userId
    );

    const after = db
      .prepare("SELECT * FROM transactions WHERE id = ?")
      .get(transactionId) as unknown as TransactionRow;
    applyCashMovements(db, userId, after);

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of TRACKED_KEYS) {
      if (before[key] !== after[key]) changes[key] = { from: before[key], to: after[key] };
    }
    if (before.customer_name !== after.customer_name || before.customer_id !== after.customer_id) {
      changes.customer = { from: before.customer_name, to: after.customer_name };
    }
    logAudit(db, userId, "transaction", transactionId, "updated", {
      receiptNo: after.receipt_no,
      changes,
    });

    return after;
  });
}

export function deleteTransaction(userId: string, transactionId: string): void {
  withTransaction((db) => {
    const txn = db
      .prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ?")
      .get(transactionId, userId) as TransactionRow | undefined;
    if (!txn) throw new ServiceError("Transaction not found.");
    db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?").run(transactionId, userId);
    logAudit(db, userId, "transaction", transactionId, "deleted", {
      receiptNo: txn.receipt_no,
      occurredAt: txn.occurred_at,
      nprMinor: txn.npr_minor,
      actualPaidMinor: txn.actual_paid_minor,
      status: txn.status,
    });
  });
}

export function getTransaction(userId: string, transactionId: string): TransactionRow | undefined {
  return getDb()
    .prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ?")
    .get(transactionId, userId) as TransactionRow | undefined;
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
  fromKey?: string;
  toKey?: string;
  sort?: TransactionSort;
  page?: number;
  pageSize?: number;
}

export function listTransactions(
  userId: string,
  filters: TransactionFilters = {}
): { rows: TransactionRow[]; total: number } {
  const db = getDb();
  const clauses: string[] = ["user_id = ?"];
  const params: (string | number)[] = [userId];

  const term = filters.search?.trim();
  if (term) {
    clauses.push("(id LIKE ? OR receipt_no LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)");
    const like = `%${term}%`;
    params.push(like, like, like, like);
  }
  if (filters.status && filters.status !== "all") {
    clauses.push("status = ?");
    params.push(filters.status);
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

  const total = (
    db.prepare(`SELECT COUNT(*) AS count FROM transactions WHERE ${where}`).get(...params) as {
      count: number;
    }
  ).count;

  const rows = db
    .prepare(
      `SELECT * FROM transactions WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, (page - 1) * pageSize) as unknown as TransactionRow[];

  return { rows, total };
}

export function getTransactionCashMovements(userId: string, transactionId: string) {
  return getDb()
    .prepare(
      `SELECT * FROM cash_movements WHERE user_id = ? AND transaction_id = ? ORDER BY currency ASC`
    )
    .all(userId, transactionId) as unknown as import("@/lib/types").CashMovementRow[];
}
