import { getDb, newId, nowIso, withTransaction } from "@/lib/db";
import { dateKeyOf } from "@/lib/dates";
import { expenseToInrMinor } from "@/lib/finance";
import type { Currency } from "@/lib/constants";
import type { ExpenseRow } from "@/lib/types";
import { logAudit } from "./audit";
import { ServiceError } from "./errors";
import { getSettingsForUser } from "./settings";

export interface ExpenseWithInr extends ExpenseRow {
  inr_equivalent_minor: number;
}

export interface ExpenseInput {
  category: string;
  amountMinor: number;
  currency: Currency;
  paymentMethod?: string;
  occurredAt: string;
  description: string;
}

export interface ExpenseFilters {
  fromKey?: string;
  toKey?: string;
  category?: string;
  monthKey?: string;
  paymentMethod?: string;
}

export interface ExpenseSummary {
  totalNprMinor: number;
  totalInrMinor: number;
  totalInrEquivalentMinor: number;
  byCategory: { category: string; count: number; inrEquivalentMinor: number }[];
}

async function expenseRate(userId: string): Promise<string> {
  return (await getSettingsForUser(userId)).default_rate;
}

export async function listExpenses(
  userId: string,
  filters: ExpenseFilters = {}
): Promise<ExpenseWithInr[]> {
  const db = getDb();
  const clauses = ["user_id = ?"];
  const params: (string | number)[] = [userId];
  if (filters.fromKey) {
    clauses.push("day_key >= ?");
    params.push(filters.fromKey);
  }
  if (filters.toKey) {
    clauses.push("day_key <= ?");
    params.push(filters.toKey);
  }
  if (filters.monthKey) {
    clauses.push("month_key = ?");
    params.push(filters.monthKey);
  }
  if (filters.category && filters.category !== "all") {
    clauses.push("category = ?");
    params.push(filters.category);
  }
  if (filters.paymentMethod && filters.paymentMethod !== "all") {
    clauses.push("payment_method = ?");
    params.push(filters.paymentMethod);
  }
  const rate = await expenseRate(userId);
  const rows = await db
    .prepare(
      `SELECT * FROM expenses WHERE ${clauses.join(" AND ")}
       ORDER BY occurred_at DESC, created_at DESC`
    )
    .all<ExpenseRow>(...params);
  return rows.map((row) => ({
    ...row,
    inr_equivalent_minor: expenseToInrMinor(row.amount_minor, row.currency, rate),
  }));
}

export async function getExpenseSummary(
  userId: string,
  filters: ExpenseFilters = {}
): Promise<ExpenseSummary> {
  const expenses = await listExpenses(userId, filters);
  let totalNprMinor = 0;
  let totalInrMinor = 0;
  const categories = new Map<string, { count: number; inrEquivalentMinor: number }>();

  for (const row of expenses) {
    if (row.currency === "NPR") totalNprMinor += row.amount_minor;
    else totalInrMinor += row.amount_minor;
    const current = categories.get(row.category) ?? { count: 0, inrEquivalentMinor: 0 };
    current.count += 1;
    current.inrEquivalentMinor += row.inr_equivalent_minor;
    categories.set(row.category, current);
  }

  return {
    totalNprMinor,
    totalInrMinor,
    totalInrEquivalentMinor: expenses.reduce((sum, row) => sum + row.inr_equivalent_minor, 0),
    byCategory: Array.from(categories.entries())
      .map(([category, value]) => ({ category, ...value }))
      .sort((a, b) => b.inrEquivalentMinor - a.inrEquivalentMinor),
  };
}

export async function createExpense(userId: string, input: ExpenseInput): Promise<ExpenseRow> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new ServiceError("Enter an expense amount greater than zero.");
  }
  const occurred = new Date(input.occurredAt);
  if (Number.isNaN(occurred.getTime())) throw new ServiceError("Invalid expense date.");
  const category = input.category.trim();
  if (category.length < 2) throw new ServiceError("Select an expense category.");
  const dayKey = dateKeyOf(occurred);
  const id = newId("exp");
  const now = nowIso();

  await withTransaction(async (db) => {
    await db
      .prepare(
        `INSERT INTO expenses (
          id, user_id, category, amount_minor, currency, payment_method, occurred_at, day_key, month_key,
          description, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(
        id,
        userId,
        category,
        input.amountMinor,
        input.currency,
        (input.paymentMethod ?? "Cash").trim() || "Cash",
        occurred.toISOString(),
        dayKey,
        dayKey.slice(0, 7),
        input.description.trim(),
        now,
        now
      );
    await logAudit(db, userId, "expense", id, "created", {
      category,
      amountMinor: input.amountMinor,
      currency: input.currency,
      paymentMethod: input.paymentMethod ?? "Cash",
    });
  });

  return (await getDb()
    .prepare("SELECT * FROM expenses WHERE id = ?")
    .get<ExpenseRow>(id)) as ExpenseRow;
}

export async function updateExpense(
  userId: string,
  expenseId: string,
  input: ExpenseInput
): Promise<void> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new ServiceError("Enter an expense amount greater than zero.");
  }
  const occurred = new Date(input.occurredAt);
  if (Number.isNaN(occurred.getTime())) throw new ServiceError("Invalid expense date.");
  const dayKey = dateKeyOf(occurred);

  await withTransaction(async (db) => {
    const before = await db
      .prepare("SELECT * FROM expenses WHERE id = ? AND user_id = ?")
      .get<ExpenseRow>(expenseId, userId);
    if (!before) throw new ServiceError("Expense not found.");
    await db
      .prepare(
        `UPDATE expenses SET category = ?, amount_minor = ?, currency = ?, payment_method = ?,
          occurred_at = ?, day_key = ?, month_key = ?, description = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        input.category.trim(),
        input.amountMinor,
        input.currency,
        (input.paymentMethod ?? before.payment_method ?? "Cash").trim() || "Cash",
        occurred.toISOString(),
        dayKey,
        dayKey.slice(0, 7),
        input.description.trim(),
        nowIso(),
        expenseId,
        userId
      );
    await logAudit(db, userId, "expense", expenseId, "updated", {
      before: {
        amountMinor: before.amount_minor,
        currency: before.currency,
        category: before.category,
        paymentMethod: before.payment_method,
      },
      after: {
        amountMinor: input.amountMinor,
        currency: input.currency,
        category: input.category.trim(),
        paymentMethod: input.paymentMethod ?? before.payment_method ?? "Cash",
      },
    });
  });
}

export async function deleteExpense(userId: string, expenseId: string): Promise<void> {
  await withTransaction(async (db) => {
    const before = await db
      .prepare("SELECT * FROM expenses WHERE id = ? AND user_id = ?")
      .get<ExpenseRow>(expenseId, userId);
    if (!before) throw new ServiceError("Expense not found.");
    await db.prepare("DELETE FROM expenses WHERE id = ? AND user_id = ?").run(expenseId, userId);
    await logAudit(db, userId, "expense", expenseId, "deleted", {
      category: before.category,
      amountMinor: before.amount_minor,
      currency: before.currency,
    });
  });
}
