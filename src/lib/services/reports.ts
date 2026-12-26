import { getDb } from "@/lib/db";
import { formatKeyLabel, isoWeekKey, isoWeekStartKey, addDaysToKey } from "@/lib/dates";
import { expenseToInrMinor } from "@/lib/finance";
import { formatCurrency, formatMoney, formatRate, formatDate, formatDayKey, formatMonthYear } from "@/lib/format";
import type { Currency } from "@/lib/constants";
import { transactionDisplay } from "@/lib/transaction-display";
import type { DailyClosingRow, TransactionRow } from "@/lib/types";
import { listExpenses } from "./expenses";
import { getSettingsForUser } from "./settings";

export type ReportType =
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly"
  | "customer"
  | "commission"
  | "expense"
  | "cash-npr"
  | "cash-inr"
  | "profit"
  | "daily-closing"
  | "cash-reconciliation"
  | "currency-wise"
  | "profit-loss"
  | "transaction";

export interface ReportColumn {
  key: string;
  label: string;
  align?: "left" | "right";
}

export interface ReportTable {
  title?: string;
  columns: ReportColumn[];
  rows: Record<string, string | number>[];
}

export interface ReportData {
  type: ReportType;
  title: string;
  subtitle: string;
  fromKey: string;
  toKey: string;
  fileBase: string;
  tables: ReportTable[];
  notes: string[];
}

const REPORT_TITLES: Record<ReportType, string> = {
  daily: "Daily Exchange Report",
  weekly: "Weekly Exchange Report",
  monthly: "Monthly Exchange Report",
  yearly: "Yearly Exchange Report",
  customer: "Customer-wise Report",
  commission: "Commission Report",
  expense: "Expense Report",
  "cash-npr": "NPR Cash Report",
  "cash-inr": "INR Cash Report",
  profit: "Business Profit Report",
  "daily-closing": "Daily Closing Report",
  "cash-reconciliation": "Cash Reconciliation Report",
  "currency-wise": "Currency-wise Report",
  "profit-loss": "Profit and Loss Statement",
  transaction: "Transaction Report",
};

export const REPORT_OPTIONS: { value: ReportType; label: string }[] = [
  { value: "daily", label: "Daily exchange" },
  { value: "weekly", label: "Weekly exchange" },
  { value: "monthly", label: "Monthly exchange" },
  { value: "yearly", label: "Yearly exchange" },
  { value: "customer", label: "Customer-wise" },
  { value: "commission", label: "Commission" },
  { value: "expense", label: "Expense" },
  { value: "cash-npr", label: "NPR cash" },
  { value: "cash-inr", label: "INR cash" },
  { value: "profit", label: "Business profit" },
  { value: "profit-loss", label: "Profit & loss statement" },
  { value: "currency-wise", label: "Currency-wise" },
  { value: "transaction", label: "Transactions" },
  { value: "daily-closing", label: "Daily closing" },
  { value: "cash-reconciliation", label: "Cash reconciliation" },
];

interface GroupRow {
  bucket: string;
  count: number;
  npr: number;
  gross: number;
  commission: number;
  paid: number;
}

async function groupedTotals(
  userId: string,
  fromKey: string,
  toKey: string,
  bucketExpr: string
): Promise<GroupRow[]> {
  return getDb()
    .prepare(
      `SELECT ${bucketExpr} AS bucket, COUNT(*) AS count,
        COALESCE(SUM(npr_minor), 0) AS npr,
        COALESCE(SUM(gross_inr_minor), 0) AS gross,
        COALESCE(SUM(commission_inr_minor), 0) AS commission,
        COALESCE(SUM(actual_paid_minor), 0) AS paid
       FROM transactions
       WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?
       GROUP BY bucket ORDER BY bucket ASC`
    )
    .all<GroupRow>(userId, fromKey, toKey);
}

function money(minor: number, precision: number): string {
  return formatMoney(minor, "INR", precision);
}

export async function buildReport(
  userId: string,
  type: ReportType,
  fromKey: string,
  toKey: string
): Promise<ReportData> {
  const settings = await getSettingsForUser(userId);
  const precision = settings.currency_precision;
  const rate = settings.default_rate;
  const db = getDb();

  const subtitle = `${formatKeyLabel(fromKey, true)} – ${formatKeyLabel(toKey, true)}`;
  const base: ReportData = {
    type,
    title: REPORT_TITLES[type],
    subtitle,
    fromKey,
    toKey,
    fileBase: `${type}-report-${fromKey}-to-${toKey}`,
    tables: [],
    notes: ["Commission values use completed transactions only. Pending and cancelled exchanges are excluded."],
  };

  switch (type) {
    case "daily":
    case "monthly":
    case "yearly": {
      const bucketExpr =
        type === "daily"
          ? "day_key"
          : type === "monthly"
            ? "month_key"
            : "substr(month_key, 1, 4)";
      const rows = await groupedTotals(userId, fromKey, toKey, bucketExpr);
      let total = { count: 0, npr: 0, gross: 0, commission: 0, paid: 0 };
      const tableRows = rows.map((row) => {
        total = {
          count: total.count + row.count,
          npr: total.npr + row.npr,
          gross: total.gross + row.gross,
          commission: total.commission + row.commission,
          paid: total.paid + row.paid,
        };
        const label =
          type === "daily"
            ? formatDayKey(row.bucket)
            : type === "monthly"
              ? formatMonthYear(row.bucket)
              : row.bucket;
        return {
          period: label,
          txns: row.count,
          npr: money(row.npr, precision),
          gross: money(row.gross, precision),
          commission: money(row.commission, precision),
          paid: money(row.paid, precision),
        };
      });
      tableRows.push({
        period: "Total",
        txns: total.count,
        npr: money(total.npr, precision),
        gross: money(total.gross, precision),
        commission: money(total.commission, precision),
        paid: money(total.paid, precision),
      });
      base.tables.push({
        columns: [
          { key: "period", label: type === "daily" ? "Date" : type === "monthly" ? "Month" : "Year" },
          { key: "txns", label: "Txns", align: "right" },
          { key: "npr", label: "NPR received", align: "right" },
          { key: "gross", label: "Gross INR", align: "right" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "paid", label: "INR paid", align: "right" },
        ],
        rows: tableRows,
      });
      break;
    }
    case "weekly": {
      const daily = await groupedTotals(userId, fromKey, toKey, "day_key");
      const weeks = new Map<string, GroupRow & { weekStart: string }>();
      for (const row of daily) {
        const weekKey = isoWeekKey(row.bucket);
        const existing = weeks.get(weekKey) ?? {
          bucket: weekKey,
          weekStart: isoWeekStartKey(row.bucket),
          count: 0,
          npr: 0,
          gross: 0,
          commission: 0,
          paid: 0,
        };
        existing.count += row.count;
        existing.npr += row.npr;
        existing.gross += row.gross;
        existing.commission += row.commission;
        existing.paid += row.paid;
        weeks.set(weekKey, existing);
      }
      let total = { count: 0, npr: 0, gross: 0, commission: 0, paid: 0 };
      const tableRows = Array.from(weeks.values()).map((row) => {
        total = {
          count: total.count + row.count,
          npr: total.npr + row.npr,
          gross: total.gross + row.gross,
          commission: total.commission + row.commission,
          paid: total.paid + row.paid,
        };
        return {
          week: `${row.bucket} · ${formatKeyLabel(row.weekStart)} – ${formatKeyLabel(addDaysToKey(row.weekStart, 6))}`,
          txns: row.count,
          npr: money(row.npr, precision),
          gross: money(row.gross, precision),
          commission: money(row.commission, precision),
          paid: money(row.paid, precision),
        };
      });
      tableRows.push({
        week: "Total",
        txns: total.count,
        npr: money(total.npr, precision),
        gross: money(total.gross, precision),
        commission: money(total.commission, precision),
        paid: money(total.paid, precision),
      });
      base.tables.push({
        columns: [
          { key: "week", label: "Week" },
          { key: "txns", label: "Txns", align: "right" },
          { key: "npr", label: "NPR received", align: "right" },
          { key: "gross", label: "Gross INR", align: "right" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "paid", label: "INR paid", align: "right" },
        ],
        rows: tableRows,
      });
      break;
    }
    case "customer": {
      const rows = await db
        .prepare(
          `SELECT MAX(customer_id) AS "customerId", MAX(customer_name) AS name, MAX(customer_phone) AS phone,
            COUNT(*) AS count,
            COALESCE(SUM(npr_minor), 0) AS npr,
            COALESCE(SUM(actual_paid_minor), 0) AS paid,
            COALESCE(SUM(commission_inr_minor), 0) AS commission,
            MAX(occurred_at) AS "lastAt"
           FROM transactions
           WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?
           GROUP BY COALESCE(customer_id, 'guest:' || customer_name || ':' || customer_phone)
           ORDER BY npr DESC`
        )
        .all<{
          customerId: string | null;
          name: string;
          phone: string;
          count: number;
          npr: number;
          paid: number;
          commission: number;
          lastAt: string;
        }>(userId, fromKey, toKey);
      base.tables.push({
        columns: [
          { key: "name", label: "Customer" },
          { key: "phone", label: "Mobile" },
          { key: "txns", label: "Txns", align: "right" },
          { key: "npr", label: "NPR exchanged", align: "right" },
          { key: "paid", label: "INR received", align: "right" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "last", label: "Last exchange" },
        ],
        rows: rows.map((row) => ({
          name: row.name || "Walk-in customer",
          phone: row.phone || "—",
          txns: row.count,
          npr: money(row.npr, precision),
          paid: money(row.paid, precision),
          commission: money(row.commission, precision),
          last: formatDate(row.lastAt),
        })),
      });
      break;
    }
    case "commission": {
      const rows = await db
        .prepare(
          `SELECT id, occurred_at AS "occurredAt", customer_name AS name, npr_minor AS npr,
            rate, customer_rate AS "customerRate", commission_inr_minor AS commission
           FROM transactions
           WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?
           ORDER BY occurred_at ASC`
        )
        .all<{
          id: string;
          occurredAt: string;
          name: string;
          npr: number;
          rate: string;
          customerRate: string;
          commission: number;
        }>(userId, fromKey, toKey);
      let totalCommission = 0;
      const tableRows = rows.map((row) => {
        totalCommission += row.commission;
        return {
          id: row.id,
          date: formatDate(row.occurredAt),
          name: row.name || "Walk-in",
          npr: money(row.npr, precision),
          rate: formatRate(row.rate),
          customerRate: formatRate(row.customerRate),
          commission: money(row.commission, precision),
        };
      });
      tableRows.push({
        id: "Total",
        date: "",
        name: `${rows.length} completed exchanges`,
        npr: "",
        rate: "",
        customerRate: "",
        commission: money(totalCommission, precision),
      });
      base.tables.push({
        columns: [
          { key: "id", label: "Transaction ID" },
          { key: "date", label: "Date" },
          { key: "name", label: "Customer" },
          { key: "npr", label: "NPR", align: "right" },
          { key: "rate", label: "Market rate", align: "right" },
          { key: "customerRate", label: "Customer rate", align: "right" },
          { key: "commission", label: "Commission INR", align: "right" },
        ],
        rows: tableRows,
      });
      break;
    }
    case "expense": {
      const expenses = await listExpenses(userId, { fromKey, toKey });
      const byCategory = new Map<string, { count: number; inr: number }>();
      let totalInr = 0;
      for (const expense of expenses) {
        totalInr += expense.inr_equivalent_minor;
        const current = byCategory.get(expense.category) ?? { count: 0, inr: 0 };
        current.count += 1;
        current.inr += expense.inr_equivalent_minor;
        byCategory.set(expense.category, current);
      }
      base.tables.push({
        title: "Expenses by category",
        columns: [
          { key: "category", label: "Category" },
          { key: "count", label: "Entries", align: "right" },
          { key: "inr", label: "Total (INR equivalent)", align: "right" },
        ],
        rows: Array.from(byCategory.entries()).map(([category, value]) => ({
          category,
          count: value.count,
          inr: money(value.inr, precision),
        })),
      });
      base.tables.push({
        title: "Expense entries",
        columns: [
          { key: "date", label: "Date" },
          { key: "category", label: "Category" },
          { key: "amount", label: "Amount", align: "right" },
          { key: "inr", label: "INR equivalent", align: "right" },
          { key: "description", label: "Description" },
        ],
        rows: [
          ...expenses.map((expense) => ({
            date: formatDate(expense.occurred_at),
            category: expense.category,
            amount: formatMoney(expense.amount_minor, expense.currency, precision),
            inr: money(expense.inr_equivalent_minor, precision),
            description: expense.description || "—",
          })),
          {
            date: "Total",
            category: "",
            amount: "",
            inr: money(totalInr, precision),
            description: "NPR expenses converted at the default exchange rate",
          },
        ],
      });
      base.notes.push(
        `NPR expenses are converted to INR at the default market rate of ${formatRate(rate)} NPR per INR.`
      );
      break;
    }
    case "cash-npr":
    case "cash-inr": {
      const currency: Currency = type === "cash-npr" ? "NPR" : "INR";
      const openingSettings =
        currency === "NPR" ? settings.opening_npr_minor : settings.opening_inr_minor;
      const before = await db
        .prepare(
          `SELECT direction, COALESCE(SUM(amount_minor), 0) AS total
           FROM cash_movements WHERE user_id = ? AND currency = ? AND day_key < ?
           GROUP BY direction`
        )
        .all<{ direction: "in" | "out"; total: number }>(userId, currency, fromKey);
      let opening = openingSettings;
      for (const row of before) opening += row.direction === "in" ? row.total : -row.total;

      const inRange = await db
        .prepare(
          `SELECT direction, source, COALESCE(SUM(amount_minor), 0) AS total
           FROM cash_movements
           WHERE user_id = ? AND currency = ? AND day_key >= ? AND day_key <= ?
           GROUP BY direction, source`
        )
        .all<{
          direction: "in" | "out";
          source: string;
          total: number;
        }>(userId, currency, fromKey, toKey);
      const totals = { txnIn: 0, txnOut: 0, manualIn: 0, manualOut: 0 };
      for (const row of inRange) {
        if (row.source === "transaction") {
          if (row.direction === "in") totals.txnIn += row.total;
          else totals.txnOut += row.total;
        } else if (row.direction === "in") {
          totals.manualIn += row.total;
        } else {
          totals.manualOut += row.total;
        }
      }
      const closing = opening + totals.txnIn + totals.manualIn - totals.txnOut - totals.manualOut;

      base.tables.push({
        title: "Balance summary",
        columns: [
          { key: "item", label: "Item" },
          { key: "amount", label: "Amount", align: "right" },
        ],
        rows: [
          { item: "Opening balance", amount: formatMoney(opening, currency, precision) },
          {
            item:
              currency === "NPR"
                ? "NPR received from exchanges"
                : "INR paid to customers",
            amount: formatMoney(currency === "NPR" ? totals.txnIn : totals.txnOut, currency, precision),
          },
          {
            item: "Cash added / other sources",
            amount: formatMoney(totals.manualIn, currency, precision),
          },
          {
            item: "Cash withdrawn / bank deposits",
            amount: formatMoney(totals.manualOut, currency, precision),
          },
          { item: "Closing balance", amount: formatMoney(closing, currency, precision) },
        ],
      });

      const movements = await db
        .prepare(
          `SELECT occurred_at AS "occurredAt", direction, source, amount_minor AS amount,
            reason, notes
           FROM cash_movements
           WHERE user_id = ? AND currency = ? AND day_key >= ? AND day_key <= ?
           ORDER BY occurred_at ASC`
        )
        .all<{
          occurredAt: string;
          direction: "in" | "out";
          source: string;
          amount: number;
          reason: string;
          notes: string;
        }>(userId, currency, fromKey, toKey);
      base.tables.push({
        title: "Cash movements",
        columns: [
          { key: "date", label: "Date" },
          { key: "type", label: "Type" },
          { key: "amount", label: "Amount", align: "right" },
          { key: "source", label: "Source" },
          { key: "reason", label: "Reason" },
          { key: "notes", label: "Notes" },
        ],
        rows: movements.map((row) => ({
          date: formatDate(row.occurredAt),
          type: row.direction === "in" ? "In" : "Out",
          amount: `${row.direction === "in" ? "+" : "−"}${formatMoney(row.amount, currency, precision)}`,
          source: row.source === "transaction" ? "Exchange" : "Manual",
          reason: row.reason,
          notes: row.notes || "—",
        })),
      });
      break;
    }
    case "profit": {
      const rows = await groupedTotals(userId, fromKey, toKey, "month_key");
      const expenseRows = await db
        .prepare(
          `SELECT month_key AS "monthKey", currency, COALESCE(SUM(amount_minor), 0) AS total
           FROM expenses WHERE user_id = ? AND day_key >= ? AND day_key <= ?
           GROUP BY month_key, currency`
        )
        .all<{ monthKey: string; currency: Currency; total: number }>(userId, fromKey, toKey);
      const expenseMap = new Map<string, number>();
      for (const row of expenseRows) {
        expenseMap.set(row.monthKey, (expenseMap.get(row.monthKey) ?? 0) + expenseToInrMinor(row.total, row.currency, rate));
      }
      let totals = { count: 0, npr: 0, commission: 0, expense: 0, net: 0 };
      const tableRows = rows.map((row) => {
        const expenses = expenseMap.get(row.bucket) ?? 0;
        totals = {
          count: totals.count + row.count,
          npr: totals.npr + row.npr,
          commission: totals.commission + row.commission,
          expense: totals.expense + expenses,
          net: totals.net + row.commission - expenses,
        };
        return {
          month: formatMonthYear(row.bucket),
          txns: row.count,
          npr: money(row.npr, precision),
          commission: money(row.commission, precision),
          expense: money(expenses, precision),
          net: money(row.commission - expenses, precision),
        };
      });
      tableRows.push({
        month: "Total",
        txns: totals.count,
        npr: money(totals.npr, precision),
        commission: money(totals.commission, precision),
        expense: money(totals.expense, precision),
        net: money(totals.net, precision),
      });
      base.tables.push({
        columns: [
          { key: "month", label: "Month" },
          { key: "txns", label: "Txns", align: "right" },
          { key: "npr", label: "NPR exchanged", align: "right" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "expense", label: "Expenses (INR)", align: "right" },
          { key: "net", label: "Net profit", align: "right" },
        ],
        rows: tableRows,
      });
      base.notes.push("Net profit = gross commission − operating expenses (INR equivalent).");
      break;
    }
    case "profit-loss": {
      const totals = await groupedTotals(userId, fromKey, toKey, "'all'");
      const rows = totals[0] ?? { bucket: "all", count: 0, npr: 0, gross: 0, commission: 0, paid: 0 };
      const expenses = await listExpenses(userId, { fromKey, toKey });
      const byCategory = new Map<string, number>();
      let totalExpense = 0;
      for (const expense of expenses) {
        totalExpense += expense.inr_equivalent_minor;
        byCategory.set(expense.category, (byCategory.get(expense.category) ?? 0) + expense.inr_equivalent_minor);
      }
      const net = rows.commission - totalExpense;
      const margin = rows.commission > 0 ? (net / rows.commission) * 100 : 0;
      const statement: Record<string, string | number>[] = [
        { line: "Gross commission earned", amount: money(rows.commission, precision) },
        ...Array.from(byCategory.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([category, amount]) => ({
            line: `Expense · ${category}`,
            amount: `− ${money(amount, precision)}`,
          })),
        { line: "Total operating expenses", amount: `− ${money(totalExpense, precision)}` },
        { line: "Net profit", amount: money(net, precision) },
      ];
      base.tables.push({
        title: "Profit & loss statement",
        columns: [
          { key: "line", label: "Line item" },
          { key: "amount", label: "Amount (INR)", align: "right" },
        ],
        rows: statement,
      });

      const months = await groupedTotals(userId, fromKey, toKey, "month_key");
      const expenseRows = await db
        .prepare(
          `SELECT month_key AS "monthKey", currency, COALESCE(SUM(amount_minor), 0) AS total
           FROM expenses WHERE user_id = ? AND day_key >= ? AND day_key <= ?
           GROUP BY month_key, currency`
        )
        .all<{ monthKey: string; currency: Currency; total: number }>(userId, fromKey, toKey);
      const expenseMap = new Map<string, number>();
      for (const row of expenseRows) {
        expenseMap.set(
          row.monthKey,
          (expenseMap.get(row.monthKey) ?? 0) + expenseToInrMinor(row.total, row.currency, rate)
        );
      }
      const monthRows = months.map((row) => {
        const expense = expenseMap.get(row.bucket) ?? 0;
        const monthNet = row.commission - expense;
        const monthMargin = row.commission > 0 ? (monthNet / row.commission) * 100 : 0;
        return {
          month: formatMonthYear(row.bucket),
          commission: money(row.commission, precision),
          expense: money(expense, precision),
          net: money(monthNet, precision),
          margin: `${monthMargin.toFixed(1)}%`,
        };
      });
      monthRows.push({
        month: "Total",
        commission: money(rows.commission, precision),
        expense: money(totalExpense, precision),
        net: money(net, precision),
        margin: `${margin.toFixed(1)}%`,
      });
      base.tables.push({
        title: "Monthly breakdown",
        columns: [
          { key: "month", label: "Month" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "expense", label: "Expenses", align: "right" },
          { key: "net", label: "Net profit", align: "right" },
          { key: "margin", label: "Net margin", align: "right" },
        ],
        rows: monthRows,
      });
      base.notes.push(
        "Net profit = gross commission − operating expenses. Pending, partially paid, cancelled and refunded exchanges are excluded."
      );
      break;
    }
    case "currency-wise": {
      const rows = await db
        .prepare(
          `SELECT from_currency AS "fromCurrency", to_currency AS "toCurrency", COUNT(*) AS count,
            COALESCE(SUM(COALESCE(from_minor, npr_minor)), 0) AS "fromTotal",
            COALESCE(SUM(COALESCE(to_gross_minor, gross_inr_minor)), 0) AS "grossTotal",
            COALESCE(SUM(COALESCE(commission_to_minor, commission_inr_minor)), 0) AS "commissionTotal",
            COALESCE(SUM(COALESCE(to_actual_paid_minor, actual_paid_minor)), 0) AS "paidTotal",
            COALESCE(SUM(commission_inr_minor), 0) AS "commissionInrTotal"
           FROM transactions
           WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?
           GROUP BY from_currency, to_currency ORDER BY count DESC`
        )
        .all<{
          fromCurrency: string;
          toCurrency: string;
          count: number;
          fromTotal: number;
          grossTotal: number;
          commissionTotal: number;
          paidTotal: number;
          commissionInrTotal: number;
        }>(userId, fromKey, toKey);
      base.tables.push({
        columns: [
          { key: "pair", label: "Currency pair" },
          { key: "txns", label: "Txns", align: "right" },
          { key: "received", label: "Received", align: "right" },
          { key: "gross", label: "Gross paid out", align: "right" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "paid", label: "Actual paid", align: "right" },
          { key: "commissionInr", label: "Commission (INR eq.)", align: "right" },
        ],
        rows: rows.map((row) => ({
          pair: `${row.fromCurrency} → ${row.toCurrency}`,
          txns: row.count,
          received: formatCurrency(row.fromTotal, row.fromCurrency, precision),
          gross: formatCurrency(row.grossTotal, row.toCurrency, precision),
          commission: formatCurrency(row.commissionTotal, row.toCurrency, precision),
          paid: formatCurrency(row.paidTotal, row.toCurrency, precision),
          commissionInr: money(row.commissionInrTotal, precision),
        })),
      });
      base.notes.push("Amounts are shown in each pair's own currencies. Commission (INR eq.) is valued in INR for comparison.");
      break;
    }
    case "transaction": {
      const rows = await db
        .prepare(
          `SELECT * FROM transactions
           WHERE user_id = ? AND day_key >= ? AND day_key <= ?
           ORDER BY occurred_at DESC, created_at DESC`
        )
        .all<TransactionRow>(userId, fromKey, toKey);
      base.tables.push({
        columns: [
          { key: "id", label: "Transaction ID" },
          { key: "date", label: "Date" },
          { key: "receipt", label: "Receipt" },
          { key: "customer", label: "Customer" },
          { key: "pair", label: "Pair" },
          { key: "received", label: "Received", align: "right" },
          { key: "rate", label: "Market rate", align: "right" },
          { key: "method", label: "Commission method" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "paid", label: "Paid out", align: "right" },
          { key: "status", label: "Status" },
          { key: "payment", label: "Payment" },
        ],
        rows: rows.map((txn) => {
          const d = transactionDisplay(txn);
          const method =
            d.commissionMethod === "percentage"
              ? `${d.commissionPercent ?? "0"}% deduction`
              : `Batta @ ${formatRate(d.businessRate)}`;
          return {
            id: txn.id,
            date: formatDate(txn.occurred_at),
            receipt: txn.receipt_no,
            customer: txn.customer_name || "Walk-in",
            pair: `${d.fromCurrency} → ${d.toCurrency}`,
            received: formatCurrency(d.fromMinor, d.fromCurrency, precision),
            rate: formatRate(d.marketRate),
            method,
            commission: formatCurrency(d.commissionToMinor, d.toCurrency, precision),
            paid: formatCurrency(d.actualPaidToMinor, d.toCurrency, precision),
            status: txn.status,
            payment: txn.payment_method,
          };
        }),
      });
      base.notes.push("Includes every transaction status recorded in the selected range.");
      break;
    }
    case "daily-closing": {
      const closings = await db
        .prepare(
          `SELECT * FROM daily_closings WHERE user_id = ? AND close_date >= ? AND close_date <= ?
           ORDER BY close_date ASC`
        )
        .all<DailyClosingRow>(userId, fromKey, toKey);
      base.tables.push({
        columns: [
          { key: "date", label: "Business day" },
          { key: "status", label: "Status" },
          { key: "txns", label: "Txns", align: "right" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "expenses", label: "Expenses", align: "right" },
          { key: "net", label: "Net profit", align: "right" },
          { key: "expNpr", label: "Expected NPR", align: "right" },
          { key: "actNpr", label: "Counted NPR", align: "right" },
          { key: "diffNpr", label: "Diff NPR", align: "right" },
          { key: "expInr", label: "Expected INR", align: "right" },
          { key: "actInr", label: "Counted INR", align: "right" },
          { key: "diffInr", label: "Diff INR", align: "right" },
          { key: "closedBy", label: "Closed by" },
          { key: "notes", label: "Notes" },
        ],
        rows: closings.map((row) => {
          let parsed: { totals?: { count?: number; commissionInrMinor?: number }; expenseInrMinor?: number; netProfitInrMinor?: number } = {};
          try {
            parsed = JSON.parse(row.snapshot);
          } catch {
            parsed = {};
          }
          const diff = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatMoney(Math.abs(value), "INR", precision)}`;
          return {
            date: row.close_date,
            status: row.status === "amended" ? "Amended" : "Closed",
            txns: parsed.totals?.count ?? 0,
            commission: money(parsed.totals?.commissionInrMinor ?? 0, precision),
            expenses: money(parsed.expenseInrMinor ?? 0, precision),
            net: money(parsed.netProfitInrMinor ?? 0, precision),
            expNpr: formatMoney(row.expected_npr_minor, "NPR", precision),
            actNpr: formatMoney(row.actual_npr_minor, "NPR", precision),
            diffNpr: diff(row.difference_npr_minor),
            expInr: formatMoney(row.expected_inr_minor, "INR", precision),
            actInr: formatMoney(row.actual_inr_minor, "INR", precision),
            diffInr: diff(row.difference_inr_minor),
            closedBy: row.closed_by_name || "—",
            notes: row.status === "amended" ? `Amended: ${row.amend_reason}` : row.notes || "—",
          };
        }),
      });
      if (closings.length === 0) {
        base.notes.push("No business days were closed in this range. Use Daily Closing to close a day.");
      }
      base.notes.push("Snapshots are preserved when a day is closed. Corrections are recorded as amendments with an audit trail.");
      break;
    }
    case "cash-reconciliation": {
      const accounts = await db
        .prepare("SELECT currency, opening_minor FROM cash_accounts WHERE user_id = ?")
        .all<{ currency: string; opening_minor: number }>(userId);
      const before = await db
        .prepare(
          `SELECT currency, COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_minor ELSE -amount_minor END), 0) AS net
           FROM cash_movements WHERE user_id = ? AND day_key < ? GROUP BY currency`
        )
        .all<{ currency: string; net: number }>(userId, fromKey);
      const range = await db
        .prepare(
          `SELECT currency, source, direction, COALESCE(SUM(amount_minor), 0) AS total
           FROM cash_movements WHERE user_id = ? AND day_key >= ? AND day_key <= ?
           GROUP BY currency, source, direction`
        )
        .all<{ currency: string; source: string; direction: "in" | "out"; total: number }>(
          userId,
          fromKey,
          toKey
        );
      const latestClosing = await db
        .prepare(
          "SELECT * FROM daily_closings WHERE user_id = ? AND close_date >= ? AND close_date <= ? ORDER BY close_date DESC LIMIT 1"
        )
        .get<DailyClosingRow>(userId, fromKey, toKey);

      const openings = new Map<string, number>();
      openings.set("NPR", settings.opening_npr_minor);
      openings.set("INR", settings.opening_inr_minor);
      for (const account of accounts) openings.set(account.currency, account.opening_minor);
      for (const row of before) openings.set(row.currency, (openings.get(row.currency) ?? 0) + row.net);

      const lines = new Map<
        string,
        { currency: string; opening: number; txIn: number; txOut: number; mIn: number; mOut: number }
      >();
      const ensureLine = (currency: string) => {
        let line = lines.get(currency);
        if (!line) {
          line = { currency, opening: openings.get(currency) ?? 0, txIn: 0, txOut: 0, mIn: 0, mOut: 0 };
          lines.set(currency, line);
        }
        return line;
      };
      for (const row of range) {
        const line = ensureLine(row.currency);
        if (row.source === "transaction") {
          if (row.direction === "in") line.txIn += row.total;
          else line.txOut += row.total;
        } else if (row.direction === "in") {
          line.mIn += row.total;
        } else {
          line.mOut += row.total;
        }
      }
      for (const currency of openings.keys()) {
        if ((openings.get(currency) ?? 0) !== 0) ensureLine(currency);
      }
      const tableRows = Array.from(lines.values())
        .sort((a, b) => {
          const rank = (code: string) => (code === "NPR" ? 0 : code === "INR" ? 1 : 2);
          return rank(a.currency) - rank(b.currency) || a.currency.localeCompare(b.currency);
        })
        .map((line) => {
          const expected = line.opening + line.txIn + line.mIn - line.txOut - line.mOut;
          const counted =
            line.currency === "NPR"
              ? latestClosing?.actual_npr_minor
              : line.currency === "INR"
                ? latestClosing?.actual_inr_minor
                : undefined;
          return {
            currency: line.currency,
            opening: formatCurrency(line.opening, line.currency, precision),
            txIn: formatCurrency(line.txIn, line.currency, precision),
            txOut: formatCurrency(line.txOut, line.currency, precision),
            mIn: formatCurrency(line.mIn, line.currency, precision),
            mOut: formatCurrency(line.mOut, line.currency, precision),
            expected: formatCurrency(expected, line.currency, precision),
            counted: counted === undefined ? "—" : formatCurrency(counted, line.currency, precision),
            difference:
              counted === undefined
                ? "—"
                : formatCurrency(counted - expected, line.currency, precision),
          };
        });
      base.tables.push({
        title: "Ledger reconciliation by currency",
        columns: [
          { key: "currency", label: "Currency" },
          { key: "opening", label: "Opening", align: "right" },
          { key: "txIn", label: "Exchange in", align: "right" },
          { key: "txOut", label: "Exchange out", align: "right" },
          { key: "mIn", label: "Added", align: "right" },
          { key: "mOut", label: "Withdrawn", align: "right" },
          { key: "expected", label: "Expected closing", align: "right" },
          { key: "counted", label: "Counted cash", align: "right" },
          { key: "difference", label: "Difference", align: "right" },
        ],
        rows: tableRows,
      });
      const closings = await db
        .prepare(
          `SELECT close_date, status, expected_npr_minor AS "expectedNpr", actual_npr_minor AS "actualNpr",
            difference_npr_minor AS "diffNpr", expected_inr_minor AS "expectedInr",
            actual_inr_minor AS "actualInr", difference_inr_minor AS "diffInr", notes
           FROM daily_closings WHERE user_id = ? AND close_date >= ? AND close_date <= ?
           ORDER BY close_date DESC`
        )
        .all<{
          close_date: string;
          status: string;
          expectedNpr: number;
          actualNpr: number;
          diffNpr: number;
          expectedInr: number;
          actualInr: number;
          diffInr: number;
          notes: string;
        }>(userId, fromKey, toKey);
      base.tables.push({
        title: "Physical cash counted at closing",
        columns: [
          { key: "date", label: "Business day" },
          { key: "status", label: "Status" },
          { key: "expNpr", label: "Expected NPR", align: "right" },
          { key: "actNpr", label: "Counted NPR", align: "right" },
          { key: "diffNpr", label: "Diff NPR", align: "right" },
          { key: "expInr", label: "Expected INR", align: "right" },
          { key: "actInr", label: "Counted INR", align: "right" },
          { key: "diffInr", label: "Diff INR", align: "right" },
          { key: "notes", label: "Notes" },
        ],
        rows: closings.map((row) => ({
          date: row.close_date,
          status: row.status === "amended" ? "Amended" : "Closed",
          expNpr: formatMoney(row.expectedNpr, "NPR", precision),
          actNpr: formatMoney(row.actualNpr, "NPR", precision),
          diffNpr: formatMoney(row.diffNpr, "NPR", precision),
          expInr: formatMoney(row.expectedInr, "INR", precision),
          actInr: formatMoney(row.actualInr, "INR", precision),
          diffInr: formatMoney(row.diffInr, "INR", precision),
          notes: row.notes || "—",
        })),
      });
      base.notes.push("Counted cash is taken from the most recent daily closing inside the selected range.");
      break;
    }
  }

  return base;
}
