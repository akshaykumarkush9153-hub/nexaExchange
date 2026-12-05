import { getDb } from "@/lib/db";
import { formatKeyLabel, isoWeekKey, isoWeekStartKey, addDaysToKey } from "@/lib/dates";
import { expenseToInrMinor } from "@/lib/finance";
import { formatMoney, formatRate, formatDate, formatDayKey, formatMonthYear } from "@/lib/format";
import type { Currency } from "@/lib/constants";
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
  | "profit";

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
];

interface GroupRow {
  bucket: string;
  count: number;
  npr: number;
  gross: number;
  commission: number;
  paid: number;
}

function groupedTotals(userId: string, fromKey: string, toKey: string, bucketExpr: string): GroupRow[] {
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
    .all(userId, fromKey, toKey) as unknown as GroupRow[];
}

function money(minor: number, precision: number): string {
  return formatMoney(minor, "INR", precision);
}

export function buildReport(
  userId: string,
  type: ReportType,
  fromKey: string,
  toKey: string
): ReportData {
  const settings = getSettingsForUser(userId);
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
      const rows = groupedTotals(userId, fromKey, toKey, bucketExpr);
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
      const daily = groupedTotals(userId, fromKey, toKey, "day_key");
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
      const rows = db
        .prepare(
          `SELECT customer_id AS customerId, customer_name AS name, customer_phone AS phone,
            COUNT(*) AS count,
            COALESCE(SUM(npr_minor), 0) AS npr,
            COALESCE(SUM(actual_paid_minor), 0) AS paid,
            COALESCE(SUM(commission_inr_minor), 0) AS commission,
            MAX(occurred_at) AS lastAt
           FROM transactions
           WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?
           GROUP BY COALESCE(customer_id, 'guest:' || customer_name || ':' || customer_phone)
           ORDER BY npr DESC`
        )
        .all(userId, fromKey, toKey) as unknown as {
        customerId: string | null;
        name: string;
        phone: string;
        count: number;
        npr: number;
        paid: number;
        commission: number;
        lastAt: string;
      }[];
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
      const rows = db
        .prepare(
          `SELECT id, occurred_at AS occurredAt, customer_name AS name, npr_minor AS npr,
            rate, customer_rate AS customerRate, commission_inr_minor AS commission
           FROM transactions
           WHERE user_id = ? AND status = 'completed' AND day_key >= ? AND day_key <= ?
           ORDER BY occurred_at ASC`
        )
        .all(userId, fromKey, toKey) as unknown as {
        id: string;
        occurredAt: string;
        name: string;
        npr: number;
        rate: string;
        customerRate: string;
        commission: number;
      }[];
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
      const expenses = listExpenses(userId, { fromKey, toKey });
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
      const before = db
        .prepare(
          `SELECT direction, COALESCE(SUM(amount_minor), 0) AS total
           FROM cash_movements WHERE user_id = ? AND currency = ? AND day_key < ?
           GROUP BY direction`
        )
        .all(userId, currency, fromKey) as unknown as { direction: "in" | "out"; total: number }[];
      let opening = openingSettings;
      for (const row of before) opening += row.direction === "in" ? row.total : -row.total;

      const inRange = db
        .prepare(
          `SELECT direction, source, COALESCE(SUM(amount_minor), 0) AS total
           FROM cash_movements
           WHERE user_id = ? AND currency = ? AND day_key >= ? AND day_key <= ?
           GROUP BY direction, source`
        )
        .all(userId, currency, fromKey, toKey) as unknown as {
        direction: "in" | "out";
        source: string;
        total: number;
      }[];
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

      const movements = db
        .prepare(
          `SELECT occurred_at AS occurredAt, direction, source, amount_minor AS amount,
            reason, notes
           FROM cash_movements
           WHERE user_id = ? AND currency = ? AND day_key >= ? AND day_key <= ?
           ORDER BY occurred_at ASC`
        )
        .all(userId, currency, fromKey, toKey) as unknown as {
        occurredAt: string;
        direction: "in" | "out";
        source: string;
        amount: number;
        reason: string;
        notes: string;
      }[];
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
      const rows = groupedTotals(userId, fromKey, toKey, "month_key");
      const expenseRows = db
        .prepare(
          `SELECT month_key AS monthKey, currency, COALESCE(SUM(amount_minor), 0) AS total
           FROM expenses WHERE user_id = ? AND day_key >= ? AND day_key <= ?
           GROUP BY month_key, currency`
        )
        .all(userId, fromKey, toKey) as unknown as { monthKey: string; currency: Currency; total: number }[];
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
  }

  return base;
}
