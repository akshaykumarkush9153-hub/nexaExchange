import { PAGE_SIZE, type Currency } from "@/lib/constants";
import { getDb, newId, nowIso, withTransaction } from "@/lib/db";
import { dateKeyOf } from "@/lib/dates";
import type { CashMovementRow } from "@/lib/types";
import { logAudit } from "./audit";
import { ServiceError } from "./errors";
import { getSettingsForUser } from "./settings";

export interface CashAccountSummary {
  currency: Currency;
  openingMinor: number;
  transactionIn: number;
  transactionOut: number;
  manualIn: number;
  manualOut: number;
  currentBalance: number;
}

export function getCashOverview(userId: string): { npr: CashAccountSummary; inr: CashAccountSummary } {
  const settings = getSettingsForUser(userId);
  const rows = getDb()
    .prepare(
      `SELECT currency, direction, source, COALESCE(SUM(amount_minor), 0) AS total
       FROM cash_movements WHERE user_id = ?
       GROUP BY currency, direction, source`
    )
    .all(userId) as unknown as { currency: Currency; direction: "in" | "out"; source: string; total: number }[];

  const build = (currency: Currency, openingMinor: number): CashAccountSummary => {
    const summary: CashAccountSummary = {
      currency,
      openingMinor,
      transactionIn: 0,
      transactionOut: 0,
      manualIn: 0,
      manualOut: 0,
      currentBalance: openingMinor,
    };
    for (const row of rows) {
      if (row.currency !== currency) continue;
      if (row.source === "transaction") {
        if (row.direction === "in") summary.transactionIn += row.total;
        else summary.transactionOut += row.total;
      } else if (row.direction === "in") {
        summary.manualIn += row.total;
      } else {
        summary.manualOut += row.total;
      }
    }
    summary.currentBalance =
      openingMinor + summary.transactionIn + summary.manualIn - summary.transactionOut - summary.manualOut;
    return summary;
  };

  return {
    npr: build("NPR", settings.opening_npr_minor),
    inr: build("INR", settings.opening_inr_minor),
  };
}

export interface CashMovementWithTxn extends CashMovementRow {
  customer_name: string | null;
  receipt_no: string | null;
}

export interface CashMovementFilters {
  currency?: Currency | "all";
  fromKey?: string;
  toKey?: string;
  page?: number;
  pageSize?: number;
}

export function listCashMovements(
  userId: string,
  filters: CashMovementFilters = {}
): { rows: CashMovementWithTxn[]; total: number } {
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

  const total = (
    db.prepare(`SELECT COUNT(*) AS count FROM cash_movements m WHERE ${where}`).get(...params) as {
      count: number;
    }
  ).count;

  const rows = db
    .prepare(
      `SELECT m.*, t.customer_name, t.receipt_no
       FROM cash_movements m
       LEFT JOIN transactions t ON t.id = m.transaction_id
       WHERE ${where}
       ORDER BY m.occurred_at DESC, m.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, (page - 1) * pageSize) as unknown as CashMovementWithTxn[];

  return { rows, total };
}

export interface CashMovementInput {
  currency: Currency;
  direction: "in" | "out";
  amountMinor: number;
  reason: string;
  notes: string;
  occurredAt: string;
}

export function addCashMovement(userId: string, input: CashMovementInput): CashMovementRow {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new ServiceError("Enter an amount greater than zero.");
  }
  const occurred = new Date(input.occurredAt);
  if (Number.isNaN(occurred.getTime())) throw new ServiceError("Invalid date and time.");
  const reason = input.reason.trim();
  if (reason.length < 2) throw new ServiceError("Enter a reason for this adjustment.");

  const dayKey = dateKeyOf(occurred);
  const id = newId("cm");
  const now = nowIso();

  withTransaction((db) => {
    db.prepare(
      `INSERT INTO cash_movements (
        id, user_id, currency, direction, amount_minor, source, transaction_id,
        reason, notes, occurred_at, day_key, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, 'manual', NULL, ?, ?, ?, ?, 0, ?)`
    ).run(
      id,
      userId,
      input.currency,
      input.direction,
      input.amountMinor,
      reason,
      input.notes.trim(),
      occurred.toISOString(),
      dayKey,
      now
    );
    logAudit(db, userId, "cash_movement", id, "created", {
      currency: input.currency,
      direction: input.direction,
      amountMinor: input.amountMinor,
      reason,
    });
  });

  return getDb().prepare("SELECT * FROM cash_movements WHERE id = ?").get(id) as unknown as CashMovementRow;
}

export function deleteCashMovement(userId: string, movementId: string): void {
  withTransaction((db) => {
    const row = db
      .prepare("SELECT * FROM cash_movements WHERE id = ? AND user_id = ?")
      .get(movementId, userId) as CashMovementRow | undefined;
    if (!row) throw new ServiceError("Cash movement not found.");
    if (row.source !== "manual") {
      throw new ServiceError(
        "This movement was created by an exchange transaction. Edit the transaction instead."
      );
    }
    db.prepare("DELETE FROM cash_movements WHERE id = ? AND user_id = ?").run(movementId, userId);
    logAudit(db, userId, "cash_movement", movementId, "deleted", {
      currency: row.currency,
      direction: row.direction,
      amountMinor: row.amount_minor,
      reason: row.reason,
    });
  });
}
