import { getDb, newId, nowIso, withTransaction } from "@/lib/db";
import { isValidDateKey, todayKey } from "@/lib/dates";
import { expenseToInrMinor } from "@/lib/finance";
import type { DailyClosingRow } from "@/lib/types";
import { logAudit } from "./audit";
import { ServiceError } from "./errors";
import { createNotification } from "./notifications";
import { getSettingsForUser } from "./settings";

export interface ClosingCashLine {
  currency: string;
  openingMinor: number;
  transactionIn: number;
  manualIn: number;
  transactionOut: number;
  manualOut: number;
  expectedClosingMinor: number;
}

export interface ClosingPendingItem {
  id: string;
  receiptNo: string;
  customerName: string;
  pair: string;
  payableMinor: number;
  status: string;
}

export interface DayClosingSnapshot {
  closeDate: string;
  generatedAt: string;
  totals: {
    count: number;
    nprMinor: number;
    grossInrMinor: number;
    commissionInrMinor: number;
    paidInrMinor: number;
  };
  statusCounts: {
    completed: number;
    pending: number;
    partially_paid: number;
    cancelled: number;
    refunded: number;
  };
  expenseInrMinor: number;
  expensesByCategory: { category: string; count: number; inrEquivalentMinor: number }[];
  netProfitInrMinor: number;
  pending: { count: number; payableInrMinor: number; items: ClosingPendingItem[] };
  cash: ClosingCashLine[];
}

export interface DailyClosingView extends DailyClosingRow {
  parsed: DayClosingSnapshot;
}

export async function computeDaySnapshot(userId: string, closeDate: string): Promise<DayClosingSnapshot> {
  if (!isValidDateKey(closeDate)) throw new ServiceError("Choose a valid closing date.");
  const db = getDb();
  const settings = await getSettingsForUser(userId);

  const [totalsRow, statusRows, expenseRows, pendingRows, pendingAgg, accounts, cashBefore, cashDay] =
    await Promise.all([
      db
        .prepare(
          `SELECT COUNT(*) AS count,
            COALESCE(SUM(npr_minor), 0) AS "nprMinor",
            COALESCE(SUM(gross_inr_minor), 0) AS "grossInrMinor",
            COALESCE(SUM(commission_inr_minor), 0) AS "commissionInrMinor",
            COALESCE(SUM(actual_paid_minor), 0) AS "paidInrMinor"
           FROM transactions WHERE user_id = ? AND status = 'completed' AND day_key = ?`
        )
        .get<DayClosingSnapshot["totals"]>(userId, closeDate),
      db
        .prepare("SELECT status, COUNT(*) AS count FROM transactions WHERE user_id = ? AND day_key = ? GROUP BY status")
        .all<{ status: string; count: number }>(userId, closeDate),
      db
        .prepare("SELECT category, currency, COALESCE(SUM(amount_minor), 0) AS total, COUNT(*) AS count FROM expenses WHERE user_id = ? AND day_key = ? GROUP BY category, currency")
        .all<{ category: string; currency: "NPR" | "INR"; total: number; count: number }>(userId, closeDate),
      db
        .prepare(
          `SELECT id, receipt_no AS "receiptNo", customer_name AS "customerName",
             (from_currency || ' → ' || to_currency) AS pair,
             actual_paid_minor AS "payableMinor", status
           FROM transactions
           WHERE user_id = ? AND status IN ('pending', 'partially_paid')
           ORDER BY occurred_at DESC LIMIT 25`
        )
        .all<ClosingPendingItem>(userId),
      db
        .prepare(
          `SELECT COUNT(*) AS count,
             COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS "pendingCount",
             COALESCE(SUM(CASE WHEN status = 'pending' THEN final_payable_minor ELSE 0 END), 0) AS "pendingPayable",
             COALESCE(SUM(CASE WHEN status = 'partially_paid' THEN 1 ELSE 0 END), 0) AS "partialCount",
             COALESCE(SUM(CASE WHEN status = 'partially_paid' THEN final_payable_minor ELSE 0 END), 0) AS "partialPayable"
           FROM transactions WHERE user_id = ? AND status IN ('pending', 'partially_paid')`
        )
        .get<{
          count: number;
          pendingCount: number;
          pendingPayable: number;
          partialCount: number;
          partialPayable: number;
        }>(userId),
      db
        .prepare("SELECT currency, opening_minor FROM cash_accounts WHERE user_id = ?")
        .all<{ currency: string; opening_minor: number }>(userId),
      db
        .prepare(
          `SELECT currency,
             COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_minor ELSE -amount_minor END), 0) AS net
           FROM cash_movements WHERE user_id = ? AND day_key < ? GROUP BY currency`
        )
        .all<{ currency: string; net: number }>(userId, closeDate),
      db
        .prepare(
          `SELECT currency, source, direction, COALESCE(SUM(amount_minor), 0) AS total
           FROM cash_movements WHERE user_id = ? AND day_key = ? GROUP BY currency, source, direction`
        )
        .all<{ currency: string; source: string; direction: "in" | "out"; total: number }>(userId, closeDate),
    ]);

  const statusCounts = { completed: 0, pending: 0, partially_paid: 0, cancelled: 0, refunded: 0 };
  for (const row of statusRows) {
    if (row.status in statusCounts) {
      statusCounts[row.status as keyof typeof statusCounts] = row.count;
    }
  }

  const expenseMap = new Map<string, { count: number; inrEquivalentMinor: number }>();
  let expenseInrMinor = 0;
  for (const row of expenseRows) {
    const inr = expenseToInrMinor(row.total, row.currency, settings.default_rate);
    expenseInrMinor += inr;
    const current = expenseMap.get(row.category) ?? { count: 0, inrEquivalentMinor: 0 };
    current.count += row.count;
    current.inrEquivalentMinor += inr;
    expenseMap.set(row.category, current);
  }
  const expensesByCategory = Array.from(expenseMap.entries())
    .map(([category, value]) => ({ category, ...value }))
    .sort((a, b) => b.inrEquivalentMinor - a.inrEquivalentMinor);

  const openings = new Map<string, number>();
  openings.set("NPR", settings.opening_npr_minor);
  openings.set("INR", settings.opening_inr_minor);
  for (const account of accounts) openings.set(account.currency, account.opening_minor);
  for (const row of cashBefore) openings.set(row.currency, (openings.get(row.currency) ?? 0) + row.net);

  const cashMap = new Map<string, ClosingCashLine>();
  const ensureCash = (currency: string): ClosingCashLine => {
    let line = cashMap.get(currency);
    if (!line) {
      line = {
        currency,
        openingMinor: openings.get(currency) ?? 0,
        transactionIn: 0,
        manualIn: 0,
        transactionOut: 0,
        manualOut: 0,
        expectedClosingMinor: 0,
      };
      cashMap.set(currency, line);
    }
    return line;
  };
  for (const currency of openings.keys()) {
    // Only show currencies that have activity today or a non-zero opening balance.
    if ((openings.get(currency) ?? 0) !== 0) ensureCash(currency);
  }
  for (const row of cashDay) {
    const line = ensureCash(row.currency);
    if (row.source === "transaction") {
      if (row.direction === "in") line.transactionIn += row.total;
      else line.transactionOut += row.total;
    } else if (row.direction === "in") {
      line.manualIn += row.total;
    } else {
      line.manualOut += row.total;
    }
  }
  for (const line of cashMap.values()) {
    line.expectedClosingMinor =
      line.openingMinor + line.transactionIn + line.manualIn - line.transactionOut - line.manualOut;
  }
  const cash = Array.from(cashMap.values()).sort((a, b) => {
    const rank = (code: string) => (code === "NPR" ? 0 : code === "INR" ? 1 : 2);
    return rank(a.currency) - rank(b.currency) || a.currency.localeCompare(b.currency);
  });

  const totals = totalsRow ?? {
    count: 0,
    nprMinor: 0,
    grossInrMinor: 0,
    commissionInrMinor: 0,
    paidInrMinor: 0,
  };
  const pendingCount = (pendingAgg?.pendingCount ?? 0) + (pendingAgg?.partialCount ?? 0);

  return {
    closeDate,
    generatedAt: nowIso(),
    totals,
    statusCounts,
    expenseInrMinor,
    expensesByCategory,
    netProfitInrMinor: totals.commissionInrMinor - expenseInrMinor,
    pending: {
      count: pendingCount,
      payableInrMinor: (pendingAgg?.pendingPayable ?? 0) + (pendingAgg?.partialPayable ?? 0),
      items: pendingRows,
    },
    cash,
  };
}

function parseSnapshot(raw: string): DayClosingSnapshot {
  try {
    return JSON.parse(raw) as DayClosingSnapshot;
  } catch {
    return {
      closeDate: "",
      generatedAt: "",
      totals: { count: 0, nprMinor: 0, grossInrMinor: 0, commissionInrMinor: 0, paidInrMinor: 0 },
      statusCounts: { completed: 0, pending: 0, partially_paid: 0, cancelled: 0, refunded: 0 },
      expenseInrMinor: 0,
      expensesByCategory: [],
      netProfitInrMinor: 0,
      pending: { count: 0, payableInrMinor: 0, items: [] },
      cash: [],
    };
  }
}

function withParsed(row: DailyClosingRow): DailyClosingView {
  return { ...row, parsed: parseSnapshot(row.snapshot) };
}

export async function getDailyClosing(
  userId: string,
  closeDate: string
): Promise<DailyClosingView | undefined> {
  const row = await getDb()
    .prepare("SELECT * FROM daily_closings WHERE user_id = ? AND close_date = ?")
    .get<DailyClosingRow>(userId, closeDate);
  return row ? withParsed(row) : undefined;
}

export async function listDailyClosings(userId: string, limit = 60): Promise<DailyClosingView[]> {
  const rows = await getDb()
    .prepare("SELECT * FROM daily_closings WHERE user_id = ? ORDER BY close_date DESC LIMIT ?")
    .all<DailyClosingRow>(userId, limit);
  return rows.map(withParsed);
}

export interface CloseDayInput {
  closeDate: string;
  actualNprMinor: number;
  actualInrMinor: number;
  notes: string;
}

export async function closeBusinessDay(
  userId: string,
  userName: string,
  input: CloseDayInput
): Promise<DailyClosingRow> {
  const closeDate = input.closeDate;
  if (!isValidDateKey(closeDate)) throw new ServiceError("Choose a valid closing date.");
  if (closeDate > todayKey()) throw new ServiceError("You cannot close a future business day.");
  if (
    !Number.isSafeInteger(input.actualNprMinor) ||
    input.actualNprMinor < 0 ||
    !Number.isSafeInteger(input.actualInrMinor) ||
    input.actualInrMinor < 0
  ) {
    throw new ServiceError("Enter the physical cash counted for NPR and INR.");
  }

  const snapshot = await computeDaySnapshot(userId, closeDate);
  const expectedNpr = snapshot.cash.find((line) => line.currency === "NPR")?.expectedClosingMinor ?? 0;
  const expectedInr = snapshot.cash.find((line) => line.currency === "INR")?.expectedClosingMinor ?? 0;
  const diffNpr = input.actualNprMinor - expectedNpr;
  const diffInr = input.actualInrMinor - expectedInr;
  const id = newId("close");
  const now = nowIso();

  await withTransaction(async (db) => {
    const existing = await db
      .prepare("SELECT id FROM daily_closings WHERE user_id = ? AND close_date = ?")
      .get<{ id: string }>(userId, closeDate);
    if (existing) {
      throw new ServiceError("This business day is already closed. Amend the closing instead.");
    }
    await db
      .prepare(
        `INSERT INTO daily_closings (
          id, user_id, close_date, status, snapshot,
          expected_npr_minor, actual_npr_minor, difference_npr_minor,
          expected_inr_minor, actual_inr_minor, difference_inr_minor,
          notes, closed_by, closed_by_name, closed_at, amended_at, amended_by_name, amend_reason,
          created_at, updated_at
        ) VALUES (?, ?, ?, 'closed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '', '', ?, ?)`
      )
      .run(
        id,
        userId,
        closeDate,
        JSON.stringify(snapshot),
        expectedNpr,
        input.actualNprMinor,
        diffNpr,
        expectedInr,
        input.actualInrMinor,
        diffInr,
        input.notes.trim(),
        userId,
        userName,
        now,
        now,
        now
      );
    await logAudit(db, userId, "daily_closing", id, "closed", {
      closeDate,
      expectedNprMinor: expectedNpr,
      actualNprMinor: input.actualNprMinor,
      differenceNprMinor: diffNpr,
      expectedInrMinor: expectedInr,
      actualInrMinor: input.actualInrMinor,
      differenceInrMinor: diffInr,
      transactions: snapshot.totals.count,
      commissionInrMinor: snapshot.totals.commissionInrMinor,
      expenseInrMinor: snapshot.expenseInrMinor,
      netProfitInrMinor: snapshot.netProfitInrMinor,
    });
  });

  if (diffNpr !== 0 || diffInr !== 0) {
    await createNotification(userId, {
      type: "cash_difference",
      severity: "warning",
      title: `Cash difference on ${closeDate} closing`,
      message: `NPR difference ${(diffNpr / 100).toFixed(2)}, INR difference ${(diffInr / 100).toFixed(2)}. Review the counted cash before the next day.`,
      link: `/closing?date=${closeDate}`,
      dedupeKey: `closing-diff:${id}`,
      entityType: "daily_closing",
      entityId: id,
    });
  }

  return (await getDb()
    .prepare("SELECT * FROM daily_closings WHERE id = ?")
    .get<DailyClosingRow>(id)) as DailyClosingRow;
}

export interface AmendClosingInput {
  actualNprMinor: number;
  actualInrMinor: number;
  notes: string;
  reason: string;
}

export async function amendDailyClosing(
  userId: string,
  userName: string,
  closingId: string,
  input: AmendClosingInput
): Promise<DailyClosingRow> {
  const reason = input.reason.trim();
  if (reason.length < 4) throw new ServiceError("Explain why this closing is being amended.");
  if (
    !Number.isSafeInteger(input.actualNprMinor) ||
    input.actualNprMinor < 0 ||
    !Number.isSafeInteger(input.actualInrMinor) ||
    input.actualInrMinor < 0
  ) {
    throw new ServiceError("Enter the physical cash counted for NPR and INR.");
  }

  await withTransaction(async (db) => {
    const before = await db
      .prepare("SELECT * FROM daily_closings WHERE id = ? AND user_id = ?")
      .get<DailyClosingRow>(closingId, userId);
    if (!before) throw new ServiceError("Closing record not found.");
    const diffNpr = input.actualNprMinor - before.expected_npr_minor;
    const diffInr = input.actualInrMinor - before.expected_inr_minor;
    const now = nowIso();
    await db
      .prepare(
        `UPDATE daily_closings SET
          status = 'amended', actual_npr_minor = ?, difference_npr_minor = ?,
          actual_inr_minor = ?, difference_inr_minor = ?, notes = ?,
          amended_at = ?, amended_by_name = ?, amend_reason = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        input.actualNprMinor,
        diffNpr,
        input.actualInrMinor,
        diffInr,
        input.notes.trim(),
        now,
        userName,
        reason,
        now,
        closingId,
        userId
      );
    await logAudit(db, userId, "daily_closing", closingId, "amended", {
      closeDate: before.close_date,
      reason,
      before: {
        actualNprMinor: before.actual_npr_minor,
        differenceNprMinor: before.difference_npr_minor,
        actualInrMinor: before.actual_inr_minor,
        differenceInrMinor: before.difference_inr_minor,
      },
      after: {
        actualNprMinor: input.actualNprMinor,
        differenceNprMinor: diffNpr,
        actualInrMinor: input.actualInrMinor,
        differenceInrMinor: diffInr,
      },
    });
  });

  return (await getDb()
    .prepare("SELECT * FROM daily_closings WHERE id = ?")
    .get<DailyClosingRow>(closingId)) as DailyClosingRow;
}
