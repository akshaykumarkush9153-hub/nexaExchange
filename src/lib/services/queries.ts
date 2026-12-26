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
import { getCashAccounts, type CashAccountSummary } from "./cash";
import { getRateOverview, type RateOverview } from "./rates";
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

async function totalsQuery(userId: string, fromKey: string, toKey: string): Promise<PeriodTotals> {
  const row = await getDb()
    .prepare(
      `SELECT COUNT(*) AS count,
        COALESCE(SUM(npr_minor), 0) AS "nprMinor",
        COALESCE(SUM(gross_inr_minor), 0) AS "grossInrMinor",
        COALESCE(SUM(commission_inr_minor), 0) AS "commissionInrMinor",
        COALESCE(SUM(actual_paid_minor), 0) AS "paidInrMinor"
       FROM transactions
       WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?`
    )
    .get<PeriodTotals>(userId, fromKey, toKey);
  return row ?? emptyTotals();
}

export async function getPeriodTotals(
  userId: string,
  fromKey: string,
  toKey: string
): Promise<PeriodTotals> {
  return totalsQuery(userId, fromKey, toKey);
}

async function expensesByMonth(userId: string, likePrefix: string): Promise<Map<string, number>> {
  const [settings, rows] = await Promise.all([
    getSettingsForUser(userId),
    getDb()
      .prepare(
        `SELECT month_key AS "monthKey", currency, COALESCE(SUM(amount_minor), 0) AS total
         FROM expenses
         WHERE user_id = ? AND month_key LIKE ?
         GROUP BY month_key, currency`
      )
      .all<{ monthKey: string; currency: "NPR" | "INR"; total: number }>(userId, `${likePrefix}%`),
  ]);
  const rate = settings.default_rate;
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

export async function getProfitSnapshot(userId: string): Promise<ProfitSnapshot> {
  const db = getDb();
  const rate = (await getSettingsForUser(userId)).default_rate;
  const currentMonthKey = todayKey().slice(0, 7);
  const previousMonthKey = monthKeyAdd(currentMonthKey, -1);

  const monthProfit = async (monthKey: string): Promise<MonthProfit> => {
    const [commissionRow, expenseRows] = await Promise.all([
      db
        .prepare(
          `SELECT COALESCE(SUM(commission_inr_minor), 0) AS total
           FROM transactions WHERE user_id = ? AND status = 'completed' AND month_key = ?`
        )
        .get<{ total: number }>(userId, monthKey),
      db
        .prepare(
          `SELECT currency, COALESCE(SUM(amount_minor), 0) AS total
           FROM expenses WHERE user_id = ? AND month_key = ? GROUP BY currency`
        )
        .all<{ currency: "NPR" | "INR"; total: number }>(userId, monthKey),
    ]);
    const commission = commissionRow?.total ?? 0;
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

  const [lifetimeRow, lifetimeExpensesRows, currentMonth, previousMonth] = await Promise.all([
    db
      .prepare(
        `SELECT COALESCE(SUM(commission_inr_minor), 0) AS total
         FROM transactions WHERE user_id = ? AND status = 'completed'`
      )
      .get<{ total: number }>(userId),
    db
      .prepare(
        `SELECT currency, COALESCE(SUM(amount_minor), 0) AS total
         FROM expenses WHERE user_id = ? GROUP BY currency`
      )
      .all<{ currency: "NPR" | "INR"; total: number }>(userId),
    monthProfit(currentMonthKey),
    monthProfit(previousMonthKey),
  ]);
  const lifetimeCommission = lifetimeRow?.total ?? 0;
  const lifetimeExpenses = lifetimeExpensesRows.reduce(
    (sum, row) => sum + expenseToInrMinor(row.total, row.currency, rate),
    0
  );

  return {
    currentMonth,
    previousMonth,
    lifetime: {
      monthKey: "lifetime",
      label: "Lifetime",
      commissionInrMinor: lifetimeCommission,
      expenseInrMinor: lifetimeExpenses,
      netMinor: lifetimeCommission - lifetimeExpenses,
    },
  };
}

export async function getDailySeries(
  userId: string,
  fromKey: string,
  toKey: string
): Promise<DailyPoint[]> {
  const rows = await getDb()
    .prepare(
      `SELECT day_key AS "dayKey", COUNT(*) AS count,
        COALESCE(SUM(npr_minor), 0) AS "nprMinor",
        COALESCE(SUM(gross_inr_minor), 0) AS "grossInrMinor",
        COALESCE(SUM(commission_inr_minor), 0) AS "commissionInrMinor",
        COALESCE(SUM(actual_paid_minor), 0) AS "paidInrMinor"
       FROM transactions
       WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?
       GROUP BY day_key ORDER BY day_key ASC`
    )
    .all<DailyPoint>(userId, fromKey, toKey);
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

export async function getYearMonths(userId: string, year: number): Promise<MonthPoint[]> {
  const db = getDb();
  const [rows, expenseMap] = await Promise.all([
    db
      .prepare(
        `SELECT month_key AS "monthKey", COUNT(*) AS count,
          COALESCE(SUM(npr_minor), 0) AS "nprMinor",
          COALESCE(SUM(gross_inr_minor), 0) AS "grossInrMinor",
          COALESCE(SUM(commission_inr_minor), 0) AS "commissionInrMinor",
          COALESCE(SUM(actual_paid_minor), 0) AS "paidInrMinor"
         FROM transactions
         WHERE user_id = ? AND status = 'completed' AND month_key LIKE ?
         GROUP BY month_key`
      )
      .all<Omit<MonthPoint, "label" | "month" | "expenseInrMinor" | "netMinor">>(
        userId,
        `${year}-%`
      ),
    expensesByMonth(userId, `${year}-`),
  ]);
  const totalsMap = new Map(rows.map((row) => [row.monthKey, row]));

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

export async function getYearlySeries(userId: string): Promise<YearPoint[]> {
  const db = getDb();
  const [settings, rows, expenseRows] = await Promise.all([
    getSettingsForUser(userId),
    db
      .prepare(
        `SELECT substr(month_key, 1, 4) AS year, COUNT(*) AS count,
          COALESCE(SUM(npr_minor), 0) AS "nprMinor",
          COALESCE(SUM(gross_inr_minor), 0) AS "grossInrMinor",
          COALESCE(SUM(commission_inr_minor), 0) AS "commissionInrMinor",
          COALESCE(SUM(actual_paid_minor), 0) AS "paidInrMinor"
         FROM transactions
         WHERE user_id = ? AND status = 'completed'
         GROUP BY year ORDER BY year ASC`
      )
      .all<Omit<YearPoint, "expenseInrMinor" | "netMinor">>(userId),
    db
      .prepare(
        `SELECT substr(month_key, 1, 4) AS year, currency, COALESCE(SUM(amount_minor), 0) AS total
         FROM expenses WHERE user_id = ? GROUP BY year, currency`
      )
      .all<{ year: string; currency: "NPR" | "INR"; total: number }>(userId),
  ]);
  const rate = settings.default_rate;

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

export async function getMonthDetail(userId: string, year: number, month: number): Promise<MonthDetail> {
  const db = getDb();
  const rate = (await getSettingsForUser(userId)).default_rate;
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  const monthly = (await getYearMonths(userId, year))[month - 1];

  const txnRows = await db
    .prepare(
      `SELECT day_key AS "dayKey", COUNT(*) AS count,
        COALESCE(SUM(npr_minor), 0) AS "nprMinor",
        COALESCE(SUM(gross_inr_minor), 0) AS "grossInrMinor",
        COALESCE(SUM(commission_inr_minor), 0) AS "commissionInrMinor",
        COALESCE(SUM(actual_paid_minor), 0) AS "paidInrMinor"
       FROM transactions
       WHERE user_id = ? AND status = 'completed' AND month_key = ?
       GROUP BY day_key`
    )
    .all<DailyPoint>(userId, monthKey);
  const txnMap = new Map(txnRows.map((row) => [row.dayKey, row]));

  const expenseRows = await db
    .prepare(
      `SELECT day_key AS "dayKey", currency, COALESCE(SUM(amount_minor), 0) AS total
       FROM expenses WHERE user_id = ? AND month_key = ? GROUP BY day_key, currency`
    )
    .all<{ dayKey: string; currency: "NPR" | "INR"; total: number }>(userId, monthKey);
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

export async function getRecentTransactions(userId: string, limit = 8): Promise<TransactionRow[]> {
  return getDb()
    .prepare(
      "SELECT * FROM transactions WHERE user_id = ? ORDER BY occurred_at DESC, created_at DESC LIMIT ?"
    )
    .all<TransactionRow>(userId, limit);
}

export async function getAvailableYears(userId: string): Promise<number[]> {
  const db = getDb();
  const rows = await db
    .prepare(
      `SELECT DISTINCT substr(month_key, 1, 4) AS year FROM transactions WHERE user_id = ?
       UNION SELECT DISTINCT substr(month_key, 1, 4) AS year FROM expenses WHERE user_id = ?
       ORDER BY year DESC`
    )
    .all<{ year: string }>(userId, userId);
  const years = new Set(rows.map((row) => Number(row.year)).filter((year) => Number.isFinite(year)));
  years.add(new Date().getUTCFullYear());
  return Array.from(years).sort((a, b) => b - a);
}

export interface TodaySnapshot {
  dayKey: string;
  expenseInrMinor: number;
  commissionInrMinor: number;
  netMinor: number;
  pendingCount: number;
  pendingPayableInrMinor: number;
  partiallyPaidCount: number;
}

export interface CurrencyFlowPoint {
  pair: string;
  count: number;
  paidMinor: number;
}

export interface CashBalancePoint {
  dayKey: string;
  label: string;
  nprMinor: number;
  inrMinor: number;
}

export async function getTodaySnapshot(userId: string): Promise<TodaySnapshot> {
  const db = getDb();
  const dayKey = todayKey();
  const [settings, txnRow, expenseRows, pendingRow] = await Promise.all([
    getSettingsForUser(userId),
    db
      .prepare(
        `SELECT COALESCE(SUM(commission_inr_minor), 0) AS commission
         FROM transactions WHERE user_id = ? AND status = 'completed' AND day_key = ?`
      )
      .get<{ commission: number }>(userId, dayKey),
    db
      .prepare("SELECT currency, COALESCE(SUM(amount_minor), 0) AS total FROM expenses WHERE user_id = ? AND day_key = ? GROUP BY currency")
      .all<{ currency: "NPR" | "INR"; total: number }>(userId, dayKey),
    db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS "pendingCount",
           COALESCE(SUM(CASE WHEN status = 'pending' THEN final_payable_minor ELSE 0 END), 0) AS "pendingPayable",
           COALESCE(SUM(CASE WHEN status = 'partially_paid' THEN 1 ELSE 0 END), 0) AS "partiallyPaidCount"
         FROM transactions WHERE user_id = ? AND status IN ('pending', 'partially_paid')`
      )
      .get<{ pendingCount: number; pendingPayable: number; partiallyPaidCount: number }>(userId),
  ]);
  const expenseInrMinor = expenseRows.reduce(
    (sum, row) => sum + expenseToInrMinor(row.total, row.currency, settings.default_rate),
    0
  );
  const commissionInrMinor = txnRow?.commission ?? 0;
  return {
    dayKey,
    expenseInrMinor,
    commissionInrMinor,
    netMinor: commissionInrMinor - expenseInrMinor,
    pendingCount: pendingRow?.pendingCount ?? 0,
    pendingPayableInrMinor: pendingRow?.pendingPayable ?? 0,
    partiallyPaidCount: pendingRow?.partiallyPaidCount ?? 0,
  };
}

export async function getCurrencyFlow(
  userId: string,
  fromKey: string,
  toKey: string
): Promise<CurrencyFlowPoint[]> {
  const rows = await getDb()
    .prepare(
      `SELECT (from_currency || ' → ' || to_currency) AS pair, COUNT(*) AS count,
        COALESCE(SUM(COALESCE(to_actual_paid_minor, actual_paid_minor)), 0) AS "paidMinor"
       FROM transactions
       WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?
       GROUP BY from_currency, to_currency
       ORDER BY count DESC, pair ASC`
    )
    .all<CurrencyFlowPoint>(userId, fromKey, toKey);
  return rows;
}

export async function getCashBalanceSeries(
  userId: string,
  fromKey: string,
  toKey: string
): Promise<CashBalancePoint[]> {
  const db = getDb();
  const [settings, beforeRows, rangeRows] = await Promise.all([
    getSettingsForUser(userId),
    db
      .prepare(
        `SELECT currency,
           COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_minor ELSE -amount_minor END), 0) AS net
         FROM cash_movements WHERE user_id = ? AND day_key < ? GROUP BY currency`
      )
      .all<{ currency: string; net: number }>(userId, fromKey),
    db
      .prepare(
        `SELECT day_key AS "dayKey", currency,
           COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_minor ELSE -amount_minor END), 0) AS net
         FROM cash_movements WHERE user_id = ? AND day_key >= ? AND day_key <= ?
         GROUP BY day_key, currency`
      )
      .all<{ dayKey: string; currency: string; net: number }>(userId, fromKey, toKey),
  ]);

  let npr = settings.opening_npr_minor;
  let inr = settings.opening_inr_minor;
  for (const row of beforeRows) {
    if (row.currency === "NPR") npr += row.net;
    else if (row.currency === "INR") inr += row.net;
  }
  const rangeMap = new Map<string, { npr: number; inr: number }>();
  for (const row of rangeRows) {
    const bucket = rangeMap.get(row.dayKey) ?? { npr: 0, inr: 0 };
    if (row.currency === "NPR") bucket.npr += row.net;
    else if (row.currency === "INR") bucket.inr += row.net;
    rangeMap.set(row.dayKey, bucket);
  }
  const points: CashBalancePoint[] = [];
  let cursor = fromKey;
  let guard = 0;
  while (cursor <= toKey && guard < 400) {
    const bucket = rangeMap.get(cursor);
    npr += bucket?.npr ?? 0;
    inr += bucket?.inr ?? 0;
    points.push({ dayKey: cursor, label: formatKeyLabel(cursor), nprMinor: npr, inrMinor: inr });
    cursor = addDaysToKey(cursor, 1);
    guard += 1;
  }
  return points;
}

export interface DashboardData {
  totals: PeriodTotals;
  profit: ProfitSnapshot;
  today: TodaySnapshot;
  cash: { npr: CashAccountSummary; inr: CashAccountSummary };
  cashAccounts: CashAccountSummary[];
  daily: DailyPoint[];
  months: MonthPoint[];
  years: YearPoint[];
  currencyFlow: CurrencyFlowPoint[];
  cashSeries: CashBalancePoint[];
  recent: TransactionRow[];
  rates: RateOverview;
}

export async function getDashboardData(
  userId: string,
  fromKey: string,
  toKey: string
): Promise<DashboardData> {
  const currentYear = Number(todayKey().slice(0, 4));
  const [totals, profit, today, cashAccounts, daily, months, years, currencyFlow, cashSeries, recent, rates] =
    await Promise.all([
      getPeriodTotals(userId, fromKey, toKey),
      getProfitSnapshot(userId),
      getTodaySnapshot(userId),
      getCashAccounts(userId),
      getDailySeries(userId, fromKey, toKey),
      getYearMonths(userId, currentYear),
      getYearlySeries(userId),
      getCurrencyFlow(userId, fromKey, toKey),
      getCashBalanceSeries(userId, fromKey, toKey),
      getRecentTransactions(userId, 8),
      getRateOverview(userId, { autoRefresh: true }),
    ]);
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
    totals,
    profit,
    today,
    cash: {
      npr: cashAccounts.find((account) => account.currency === "NPR") ?? fallback("NPR"),
      inr: cashAccounts.find((account) => account.currency === "INR") ?? fallback("INR"),
    },
    cashAccounts,
    daily,
    months,
    years,
    currencyFlow,
    cashSeries,
    recent,
    rates,
  };
}
