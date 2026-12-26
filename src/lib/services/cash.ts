import { PAGE_SIZE } from "@/lib/constants";
import { isSupportedCurrency } from "@/lib/currencies";
import { getDb, newId, nowIso, withTransaction } from "@/lib/db";
import { dateKeyOf } from "@/lib/dates";
import type { CashMovementRow } from "@/lib/types";
import { logAudit } from "./audit";
import { ServiceError } from "./errors";
import { getSettingsForUser } from "./settings";

export interface CashAccountSummary {
  currency: string;
  openingMinor: number;
  transactionIn: number;
  transactionOut: number;
  manualIn: number;
  manualOut: number;
  currentBalance: number;
  movementCount: number;
}

/**
 * Balances for every currency that has an opening balance or any ledger
 * movement, always including the home currencies NPR and INR.
 */
export async function getCashAccounts(userId: string): Promise<CashAccountSummary[]> {
  const db = getDb();
  const [settings, rows, accounts] = await Promise.all([
    getSettingsForUser(userId),
    db
      .prepare(
        `SELECT currency, direction, source, COALESCE(SUM(amount_minor), 0) AS total, COUNT(*) AS count
         FROM cash_movements WHERE user_id = ?
         GROUP BY currency, direction, source`
      )
      .all<{ currency: string; direction: "in" | "out"; source: string; total: number; count: number }>(
        userId
      ),
    db
      .prepare("SELECT currency, opening_minor FROM cash_accounts WHERE user_id = ?")
      .all<{ currency: string; opening_minor: number }>(userId),
  ]);

  const openings = new Map<string, number>();
  openings.set("NPR", settings.opening_npr_minor);
  openings.set("INR", settings.opening_inr_minor);
  for (const account of accounts) {
    openings.set(account.currency, account.opening_minor);
  }

  const summaries = new Map<string, CashAccountSummary>();
  const ensure = (currency: string): CashAccountSummary => {
    let summary = summaries.get(currency);
    if (!summary) {
      const openingMinor = openings.get(currency) ?? 0;
      summary = {
        currency,
        openingMinor,
        transactionIn: 0,
        transactionOut: 0,
        manualIn: 0,
        manualOut: 0,
        currentBalance: openingMinor,
        movementCount: 0,
      };
      summaries.set(currency, summary);
    }
    return summary;
  };
  for (const currency of openings.keys()) ensure(currency);
  for (const row of rows) {
    const summary = ensure(row.currency);
    summary.movementCount += row.count;
    if (row.source === "transaction") {
      if (row.direction === "in") summary.transactionIn += row.total;
      else summary.transactionOut += row.total;
    } else if (row.direction === "in") {
      summary.manualIn += row.total;
    } else {
      summary.manualOut += row.total;
    }
  }
  for (const summary of summaries.values()) {
    summary.currentBalance =
      summary.openingMinor +
      summary.transactionIn +
      summary.manualIn -
      summary.transactionOut -
      summary.manualOut;
  }
  const order = (currency: string) =>
    currency === "NPR" ? 0 : currency === "INR" ? 1 : 2;
  return Array.from(summaries.values()).sort(
    (a, b) => order(a.currency) - order(b.currency) || a.currency.localeCompare(b.currency)
  );
}

/** Legacy two-currency view used by the dashboard; includes non-NPR/INR movements if present. */
export async function getCashOverview(
  userId: string
): Promise<{ npr: CashAccountSummary; inr: CashAccountSummary }> {
  const accounts = await getCashAccounts(userId);
  const fallback = (currency: string): CashAccountSummary => ({
    currency,
    openingMinor: 0,
    transactionIn: 0,
    transactionOut: 0,
    manualIn: 0,
    manualOut: 0,
    currentBalance: 0,
    movementCount: 0,
  });
  return {
    npr: accounts.find((account) => account.currency === "NPR") ?? fallback("NPR"),
    inr: accounts.find((account) => account.currency === "INR") ?? fallback("INR"),
  };
}

export interface CashMovementWithTxn extends CashMovementRow {
  customer_name: string | null;
  receipt_no: string | null;
}

export interface CashMovementFilters {
  currency?: string;
  fromKey?: string;
  toKey?: string;
  page?: number;
  pageSize?: number;
}

export async function listCashMovements(
  userId: string,
  filters: CashMovementFilters = {}
): Promise<{ rows: CashMovementWithTxn[]; total: number }> {
  const db = getDb();
  const clauses: string[] = ["m.user_id = ?"];
  const params: (string | number)[] = [userId];
  if (filters.currency && filters.currency !== "all") {
    clauses.push("m.currency = ?");
    params.push(filters.currency);
  }
  if (filters.fromKey) {
    clauses.push("m.day_key >= ?");
    params.push(filters.fromKey);
  }
  if (filters.toKey) {
    clauses.push("m.day_key <= ?");
    params.push(filters.toKey);
  }
  const where = clauses.join(" AND ");
  const pageSize = Math.min(Math.max(filters.pageSize ?? PAGE_SIZE, 1), 200);
  const page = Math.max(filters.page ?? 1, 1);

  const totalRow = await db
    .prepare(`SELECT COUNT(*) AS count FROM cash_movements m WHERE ${where}`)
    .get<{ count: number }>(...params);
  const total = totalRow?.count ?? 0;

  const rows = await db
    .prepare(
      `SELECT m.*, t.customer_name, t.receipt_no
       FROM cash_movements m
       LEFT JOIN transactions t ON t.id = m.transaction_id
       WHERE ${where}
       ORDER BY m.occurred_at DESC, m.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all<CashMovementWithTxn>(...params, pageSize, (page - 1) * pageSize);

  return { rows, total };
}

export interface CashMovementInput {
  currency: string;
  direction: "in" | "out";
  amountMinor: number;
  reason: string;
  notes: string;
  occurredAt: string;
}

export async function addCashMovement(
  userId: string,
  input: CashMovementInput
): Promise<CashMovementRow> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new ServiceError("Enter an amount greater than zero.");
  }
  const currency = input.currency.trim().toUpperCase();
  if (!isSupportedCurrency(currency)) throw new ServiceError("That currency is not supported.");
  const occurred = new Date(input.occurredAt);
  if (Number.isNaN(occurred.getTime())) throw new ServiceError("Invalid date and time.");
  const reason = input.reason.trim();
  if (reason.length < 2) throw new ServiceError("Enter a reason for this adjustment.");

  const dayKey = dateKeyOf(occurred);
  const id = newId("cm");
  const now = nowIso();

  await withTransaction(async (db) => {
    await db
      .prepare(
        `INSERT INTO cash_movements (
          id, user_id, currency, direction, amount_minor, source, transaction_id,
          reason, notes, occurred_at, day_key, is_demo, created_at
        ) VALUES (?, ?, ?, ?, ?, 'manual', NULL, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        id,
        userId,
        currency,
        input.direction,
        input.amountMinor,
        reason,
        input.notes.trim(),
        occurred.toISOString(),
        dayKey,
        now
      );
    await logAudit(db, userId, "cash_movement", id, "created", {
      currency,
      direction: input.direction,
      amountMinor: input.amountMinor,
      reason,
    });
  });

  return (await getDb()
    .prepare("SELECT * FROM cash_movements WHERE id = ?")
    .get<CashMovementRow>(id)) as CashMovementRow;
}

export async function deleteCashMovement(userId: string, movementId: string): Promise<void> {
  await withTransaction(async (db) => {
    const row = await db
      .prepare("SELECT * FROM cash_movements WHERE id = ? AND user_id = ?")
      .get<CashMovementRow>(movementId, userId);
    if (!row) throw new ServiceError("Cash movement not found.");
    if (row.source !== "manual") {
      throw new ServiceError(
        "This movement was created by an exchange transaction. Edit the transaction instead."
      );
    }
    await db.prepare("DELETE FROM cash_movements WHERE id = ? AND user_id = ?").run(movementId, userId);
    await logAudit(db, userId, "cash_movement", movementId, "deleted", {
      currency: row.currency,
      direction: row.direction,
      amountMinor: row.amount_minor,
      reason: row.reason,
    });
  });
}
