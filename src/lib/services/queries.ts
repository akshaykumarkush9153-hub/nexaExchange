import { getDb } from "@/lib/db";
import {
  addDaysToKey,
  formatKeyLabel,
  isoWeekKey,
  isoWeekStartKey,
  monthShort,
  todayKey,
} from "@/lib/dates";
import { expenseToInrMinor } from "@/lib/finance";
import type { TransactionRow } from "@/lib/types";
import { getCashOverview, type CashAccountSummary } from "./cash";
import { getSettingsForUser } from "./settings";

export interface PeriodTotals {
  count: number;
  nprMinor: number;
  grossInrMinor: number;
  commissionInrMinor: number;
  paidInrMinor: number;
}

export interface DailyPoint extends PeriodTotals {
  dayKey: string;
  label: string;
}

export interface MonthPoint extends PeriodTotals {
  monthKey: string;
  label: string;
  month: number;
  expenseInrMinor: number;
  netMinor: number;
}

export interface YearPoint extends PeriodTotals {
  year: string;
  expenseInrMinor: number;
  netMinor: number;
}

export interface MonthProfit {
  monthKey: string;
  label: string;
  commissionInrMinor: number;
  expenseInrMinor: number;
  netMinor: number;
}

export interface ProfitSnapshot {
  currentMonth: MonthProfit;
  previousMonth: MonthProfit;
  lifetime: MonthProfit;
}

function emptyTotals(): PeriodTotals {
  return { count: 0, nprMinor: 0, grossInrMinor: 0, commissionInrMinor: 0, paidInrMinor: 0 };
}

function totalsQuery(userId: string, fromKey: string, toKey: string): PeriodTotals {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS count,
        COALESCE(SUM(npr_minor), 0) AS nprMinor,
        COALESCE(SUM(gross_inr_minor), 0) AS grossInrMinor,
        COALESCE(SUM(commission_inr_minor), 0) AS commissionInrMinor,
        COALESCE(SUM(actual_paid_minor), 0) AS paidInrMinor
       FROM transactions
       WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?`
    )
    .get(userId, fromKey, toKey) as unknown as PeriodTotals;
  return row;
}

export function getPeriodTotals(userId: string, fromKey: string, toKey: string): PeriodTotals {
  return totalsQuery(userId, fromKey, toKey);
}

function expensesByMonth(userId: string, likePrefix: string): Map<string, number> {
  const rate = getSettingsForUser(userId).default_rate;
  const rows = getDb()
    .prepare(
      `SELECT month_key AS monthKey, currency, COALESCE(SUM(amount_minor), 0) AS total
       FROM expenses
       WHERE user_id = ? AND month_key LIKE ?
       GROUP BY month_key, currency`
    )
    .all(userId, `${likePrefix}%`) as unknown as { monthKey: string; currency: "NPR" | "INR"; total: number }[];
  const result = new Map<string, number>();
  for (const row of rows) {
    result.set(
      row.monthKey,
      (result.get(row.monthKey) ?? 0) + expenseToInrMinor(row.total, row.currency, rate)
    );
  }
  return result;
}

function monthKeyAdd(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const absolute = y * 12 + (m - 1) + delta;
  const year = Math.floor(absolute / 12);
  const month = (absolute % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function getProfitSnapshot(userId: string): ProfitSnapshot {
  const db = getDb();
  const rate = getSettingsForUser(userId).default_rate;
  const currentMonthKey = todayKey().slice(0, 7);
  const previousMonthKey = monthKeyAdd(currentMonthKey, -1);

  const monthProfit = (monthKey: string): MonthProfit => {
    const commission = (
      db
        .prepare(
          `SELECT COALESCE(SUM(commission_inr_minor), 0) AS total
           FROM transactions WHERE user_id = ? AND status = 'completed' AND month_key = ?`
        )
        .get(userId, monthKey) as { total: number }
    ).total;
    const expenseRows = db
      .prepare(
        `SELECT currency, COALESCE(SUM(amount_minor), 0) AS total
         FROM expenses WHERE user_id = ? AND month_key = ? GROUP BY currency`
      )
      .all(userId, monthKey) as unknown as { currency: "NPR" | "INR"; total: number }[];
    const expenses = expenseRows.reduce(
      (sum, row) => sum + expenseToInrMinor(row.total, row.currency, rate),
      0
    );
    const [y, m] = monthKey.split("-").map(Number);
    const label = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      month: "long",
      year: "numeric",
    }).format(new Date(Date.UTC(y, m - 1, 1)));
    return {
      monthKey,
      label,
      commissionInrMinor: commission,
      expenseInrMinor: expenses,
      netMinor: commission - expenses,
    };
  };

  const lifetimeCommission = (
    db
      .prepare(
        `SELECT COALESCE(SUM(commission_inr_minor), 0) AS total
         FROM transactions WHERE user_id = ? AND status = 'completed'`
      )
      .get(userId) as { total: number }
  ).total;
  const lifetimeExpensesRows = db
    .prepare(
      `SELECT currency, COALESCE(SUM(amount_minor), 0) AS total
       FROM expenses WHERE user_id = ? GROUP BY currency`
    )
    .all(userId) as unknown as { currency: "NPR" | "INR"; total: number }[];
  const lifetimeExpenses = lifetimeExpensesRows.reduce(
    (sum, row) => sum + expenseToInrMinor(row.total, row.currency, rate),
    0
  );

  return {
    currentMonth: monthProfit(currentMonthKey),
    previousMonth: monthProfit(previousMonthKey),
    lifetime: {
      monthKey: "lifetime",
      label: "Lifetime",
      commissionInrMinor: lifetimeCommission,
      expenseInrMinor: lifetimeExpenses,
      netMinor: lifetimeCommission - lifetimeExpenses,
    },
  };
}

export function getDailySeries(userId: string, fromKey: string, toKey: string): DailyPoint[] {
  const rows = getDb()
    .prepare(
      `SELECT day_key AS dayKey, COUNT(*) AS count,
        COALESCE(SUM(npr_minor), 0) AS nprMinor,
        COALESCE(SUM(gross_inr_minor), 0) AS grossInrMinor,
        COALESCE(SUM(commission_inr_minor), 0) AS commissionInrMinor,
        COALESCE(SUM(actual_paid_minor), 0) AS paidInrMinor
       FROM transactions
       WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?
       GROUP BY day_key ORDER BY day_key ASC`
    )
    .all(userId, fromKey, toKey) as unknown as DailyPoint[];
  const map = new Map(rows.map((row) => [row.dayKey, row]));
  const points: DailyPoint[] = [];
  let cursor = fromKey;
  let guard = 0;
  while (cursor <= toKey && guard < 400) {
    const existing = map.get(cursor);
    points.push({
      dayKey: cursor,
      label: formatKeyLabel(cursor),
      ...(existing ?? emptyTotals()),
    });
    cursor = addDaysToKey(cursor, 1);
    guard += 1;
  }
  return points;
}

export function getYearMonths(userId: string, year: number): MonthPoint[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT month_key AS monthKey, COUNT(*) AS count,
        COALESCE(SUM(npr_minor), 0) AS nprMinor,
        COALESCE(SUM(gross_inr_minor), 0) AS grossInrMinor,
        COALESCE(SUM(commission_inr_minor), 0) AS commissionInrMinor,
        COALESCE(SUM(actual_paid_minor), 0) AS paidInrMinor
       FROM transactions
       WHERE user_id = ? AND status = 'completed' AND month_key LIKE ?
       GROUP BY month_key`
    )
    .all(userId, `${year}-%`) as unknown as Omit<MonthPoint, "label" | "month" | "expenseInrMinor" | "netMinor">[];
  const totalsMap = new Map(rows.map((row) => [row.monthKey, row]));
  const expenseMap = expensesByMonth(userId, `${year}-`);

  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const monthKey = `${year}-${String(month).padStart(2, "0")}`;
    const totals = totalsMap.get(monthKey) ?? emptyTotals();
    const expenseInrMinor = expenseMap.get(monthKey) ?? 0;
    return {
      monthKey,
      month,
      label: monthShort(month),
      ...totals,
      expenseInrMinor,
      netMinor: totals.commissionInrMinor - expenseInrMinor,
    };
  });
}

export function getYearlySeries(userId: string): YearPoint[] {
  const db = getDb();
  const rate = getSettingsForUser(userId).default_rate;
  const rows = db
    .prepare(
      `SELECT substr(month_key, 1, 4) AS year, COUNT(*) AS count,
        COALESCE(SUM(npr_minor), 0) AS nprMinor,
        COALESCE(SUM(gross_inr_minor), 0) AS grossInrMinor,
        COALESCE(SUM(commission_inr_minor), 0) AS commissionInrMinor,
        COALESCE(SUM(actual_paid_minor), 0) AS paidInrMinor
       FROM transactions
       WHERE user_id = ? AND status = 'completed'
       GROUP BY year ORDER BY year ASC`
    )
    .all(userId) as unknown as Omit<YearPoint, "expenseInrMinor" | "netMinor">[];
  const expenseRows = db
    .prepare(
      `SELECT substr(month_key, 1, 4) AS year, currency, COALESCE(SUM(amount_minor), 0) AS total
       FROM expenses WHERE user_id = ? GROUP BY year, currency`
    )
    .all(userId) as unknown as { year: string; currency: "NPR" | "INR"; total: number }[];

  const expenseMap = new Map<string, number>();
  for (const row of expenseRows) {
    expenseMap.set(row.year, (expenseMap.get(row.year) ?? 0) + expenseToInrMinor(row.total, row.currency, rate));
  }

  const currentYear = String(new Date().getUTCFullYear());
  const years = new Set(rows.map((row) => row.year));
  years.add(currentYear);
  for (const year of expenseMap.keys()) years.add(year);

  const totalsMap = new Map(rows.map((row) => [row.year, row]));
  return Array.from(years)
    .sort()
    .map((year) => {
      const totals = totalsMap.get(year) ?? emptyTotals();
      const expenseInrMinor = expenseMap.get(year) ?? 0;
      return {
        year,
        ...totals,
        expenseInrMinor,
        netMinor: totals.commissionInrMinor - expenseInrMinor,
      };
    });
}

export interface DayDetailPoint extends DailyPoint {
  expenseInrMinor: number;
  netMinor: number;
}

export interface WeekPoint {
  weekKey: string;
  label: string;
  startKey: string;
  endKey: string;
  count: number;
  nprMinor: number;
  grossInrMinor: number;
  commissionInrMinor: number;
  paidInrMinor: number;
  expenseInrMinor: number;
  netMinor: number;
}

export interface MonthDetail {
  month: MonthPoint;
  days: DayDetailPoint[];
  weeks: WeekPoint[];
}

export function getMonthDetail(userId: string, year: number, month: number): MonthDetail {
  const db = getDb();
  const rate = getSettingsForUser(userId).default_rate;
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  const monthly = getYearMonths(userId, year)[month - 1];

  const txnRows = db
    .prepare(
      `SELECT day_key AS dayKey, COUNT(*) AS count,
        COALESCE(SUM(npr_minor), 0) AS nprMinor,
        COALESCE(SUM(gross_inr_minor), 0) AS grossInrMinor,
        COALESCE(SUM(commission_inr_minor), 0) AS commissionInrMinor,
        COALESCE(SUM(actual_paid_minor), 0) AS paidInrMinor
       FROM transactions
       WHERE user_id = ? AND status = 'completed' AND month_key = ?
       GROUP BY day_key`
    )
    .all(userId, monthKey) as unknown as DailyPoint[];
  const txnMap = new Map(txnRows.map((row) => [row.dayKey, row]));

  const expenseRows = db
    .prepare(
      `SELECT day_key AS dayKey, currency, COALESCE(SUM(amount_minor), 0) AS total
       FROM expenses WHERE user_id = ? AND month_key = ? GROUP BY day_key, currency`
    )
    .all(userId, monthKey) as unknown as { dayKey: string; currency: "NPR" | "INR"; total: number }[];
  const expenseMap = new Map<string, number>();
  for (const row of expenseRows) {
    expenseMap.set(row.dayKey, (expenseMap.get(row.dayKey) ?? 0) + expenseToInrMinor(row.total, row.currency, rate));
  }

  const days: DayDetailPoint[] = [];
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dayKey = `${monthKey}-${String(day).padStart(2, "0")}`;
    const totals = txnMap.get(dayKey) ?? emptyTotals();
    const expenseInrMinor = expenseMap.get(dayKey) ?? 0;
    days.push({
      dayKey,
      label: formatKeyLabel(dayKey),
      ...totals,
      expenseInrMinor,
      netMinor: totals.commissionInrMinor - expenseInrMinor,
    });
  }

  const weekMap = new Map<string, WeekPoint>();
  for (const day of days) {
    const weekKey = isoWeekKey(day.dayKey);
    const startKey = isoWeekStartKey(day.dayKey);
    const week = weekMap.get(weekKey) ?? {
      weekKey,
      label: `${formatKeyLabel(startKey)} – ${formatKeyLabel(addDaysToKey(startKey, 6))}`,
      startKey,
      endKey: addDaysToKey(startKey, 6),
      count: 0,
      nprMinor: 0,
      grossInrMinor: 0,
      commissionInrMinor: 0,
      paidInrMinor: 0,
      expenseInrMinor: 0,
      netMinor: 0,
    };
    week.count += day.count;
    week.nprMinor += day.nprMinor;
    week.grossInrMinor += day.grossInrMinor;
    week.commissionInrMinor += day.commissionInrMinor;
    week.paidInrMinor += day.paidInrMinor;
    week.expenseInrMinor += day.expenseInrMinor;
    week.netMinor += day.netMinor;
    weekMap.set(weekKey, week);
  }

  return { month: monthly, days, weeks: Array.from(weekMap.values()) };
}

export function getRecentTransactions(userId: string, limit = 8): TransactionRow[] {
  return getDb()
    .prepare(
      "SELECT * FROM transactions WHERE user_id = ? ORDER BY occurred_at DESC, created_at DESC LIMIT ?"
    )
    .all(userId, limit) as unknown as TransactionRow[];
}

export function getAvailableYears(userId: string): number[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT DISTINCT substr(month_key, 1, 4) AS year FROM transactions WHERE user_id = ?
       UNION SELECT DISTINCT substr(month_key, 1, 4) AS year FROM expenses WHERE user_id = ?
       ORDER BY year DESC`
    )
    .all(userId, userId) as unknown as { year: string }[];
  const years = new Set(rows.map((row) => Number(row.year)).filter((year) => Number.isFinite(year)));
  years.add(new Date().getUTCFullYear());
  return Array.from(years).sort((a, b) => b - a);
}

export interface DashboardData {
  totals: PeriodTotals;
  profit: ProfitSnapshot;
  cash: { npr: CashAccountSummary; inr: CashAccountSummary };
  daily: DailyPoint[];
  months: MonthPoint[];
  years: YearPoint[];
  recent: TransactionRow[];
}

export function getDashboardData(userId: string, fromKey: string, toKey: string): DashboardData {
  const currentYear = Number(todayKey().slice(0, 4));
  return {
    totals: getPeriodTotals(userId, fromKey, toKey),
    profit: getProfitSnapshot(userId),
    cash: getCashOverview(userId),
    daily: getDailySeries(userId, fromKey, toKey),
    months: getYearMonths(userId, currentYear),
    years: getYearlySeries(userId),
    recent: getRecentTransactions(userId, 8),
  };
}
