import { Suspense } from "react";
import type { Metadata } from "next";
import { CreditCard, ReceiptText } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  SectionHeading,
  Select,
  StatCard,
} from "@/components/ui/primitives";
import { DateFilter } from "@/components/ui/date-filter";
import { ExportButtons, type ExportTable } from "@/components/ui/export-buttons";
import { ExpenseDialog } from "@/components/expenses/expense-dialog";
import { DeleteExpenseButton } from "@/components/expenses/delete-expense-button";
import { requireUserWithSettings } from "@/lib/services/auth";
import { getExpenseSummary, listExpenses } from "@/lib/services/expenses";
import { presetRange, formatKeyLabel } from "@/lib/dates";
import { formatDate, formatInr, formatMoney, formatNpr } from "@/lib/format";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from "@/lib/constants";

export const metadata: Metadata = { title: "Expenses" };

type SearchParams = { range?: string; from?: string; to?: string; category?: string; paymentMethod?: string };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user, settings } = await requireUserWithSettings();
  const params = await searchParams;
  const range = presetRange(params.range ?? "this-month", params.from, params.to);
  const category = (EXPENSE_CATEGORIES as readonly string[]).includes(params.category ?? "")
    ? (params.category as string)
    : "all";
  const paymentMethod = (PAYMENT_METHODS as readonly string[]).includes(params.paymentMethod ?? "")
    ? (params.paymentMethod as string)
    : "all";

  const filters = { fromKey: range.fromKey, toKey: range.toKey, category, paymentMethod };
  const expenses = await listExpenses(user.id, filters);
  const summary = await getExpenseSummary(user.id, filters);
  const precision = settings.currency_precision;
  const maxCategory = Math.max(...summary.byCategory.map((item) => item.inrEquivalentMinor), 1);

  const exportTable: ExportTable = {
    title: "Expenses",
    columns: [
      { key: "date", label: "Date" },
      { key: "category", label: "Category" },
      { key: "description", label: "Description" },
      { key: "amount", label: "Amount", align: "right" },
      { key: "currency", label: "Currency" },
      { key: "method", label: "Payment method" },
      { key: "inr", label: "INR equivalent", align: "right" },
    ],
    rows: expenses.map((expense) => ({
      date: formatKeyLabel(expense.day_key, true),
      category: expense.category,
      description: expense.description,
      amount: formatMoney(expense.amount_minor, expense.currency, precision),
      currency: expense.currency,
      method: expense.payment_method || "Cash",
      inr: formatInr(expense.inr_equivalent_minor, precision),
    })),
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Expenses"
        title="Business expenses"
        description="Rent, staff, transport, utilities and more. Expenses are deducted from commission when calculating net profit."
        actions={
          <>
            <ExportButtons
              title="Expense report"
              subtitle={`${range.label} · ${formatInr(summary.totalInrEquivalentMinor, precision)} INR equivalent`}
              tables={[exportTable]}
              fileBase="nexaexchange-expenses"
            />
            <ExpenseDialog mode="create" />
          </>
        }
      />

      <Suspense fallback={<div className="h-9 animate-pulse rounded-xl bg-[#e6ece7]" />}>
        <DateFilter preset={range.preset} fromKey={range.fromKey} toKey={range.toKey} basePath="/expenses" />
      </Suspense>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="INR equivalent"
          value={formatInr(summary.totalInrEquivalentMinor, precision)}
          hint={`${expenses.length} expense${expenses.length === 1 ? "" : "s"} in range`}
          variant="brand"
          icon={<CreditCard size={17} />}
        />
        <StatCard label="NPR expenses" value={formatNpr(summary.totalNprMinor, precision)} hint="Recorded in NPR" />
        <StatCard label="INR expenses" value={formatInr(summary.totalInrMinor, precision)} hint="Recorded in INR" />
        <StatCard
          label="Top category"
          value={summary.byCategory[0]?.category ?? "—"}
          hint={
            summary.byCategory[0]
              ? formatInr(summary.byCategory[0].inrEquivalentMinor, precision)
              : "No expenses in range"
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)]">
        <Card className="p-4 sm:p-5">
          <SectionHeading title="By category" subtitle="INR equivalent in the selected range" />
          {summary.byCategory.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-mute">No expenses to summarise.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {summary.byCategory.map((item) => (
                <li key={item.category}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-ink">
                      {item.category}
                      <span className="ml-1 font-normal text-ink-mute">· {item.count}</span>
                    </span>
                    <span className="nums font-bold text-ink-soft">
                      {formatInr(item.inrEquivalentMinor, precision)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#eef3ef]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand to-[#3ed49c]"
                      style={{ width: `${Math.max((item.inrEquivalentMinor / maxCategory) * 100, 3)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-1 pt-4 sm:px-5">
            <SectionHeading
              title="Expense records"
              subtitle={`${range.label}${category !== "all" ? ` · ${category}` : ""}${paymentMethod !== "all" ? ` · ${paymentMethod}` : ""}`}
            />
            <form method="get" action="/expenses" className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="range" value={range.preset} />
              {range.preset === "custom" ? (
                <>
                  <input type="hidden" name="from" value={range.fromKey} />
                  <input type="hidden" name="to" value={range.toKey} />
                </>
              ) : null}
              <Select name="category" defaultValue={category} className="h-9 w-36 text-xs" aria-label="Filter by category">
                <option value="all">All categories</option>
                {EXPENSE_CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
              <Select
                name="paymentMethod"
                defaultValue={paymentMethod}
                className="h-9 w-36 text-xs"
                aria-label="Filter by payment method"
              >
                <option value="all">All payment methods</option>
                {PAYMENT_METHODS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
              <Button size="sm" type="submit" variant="dark">
                Filter
              </Button>
            </form>
          </div>

          {expenses.length === 0 ? (
            <EmptyState
              icon={<ReceiptText size={19} />}
              title="No expenses in this range"
              description="Record rent, staff, transport and other costs to see accurate net profit."
              action={<ExpenseDialog mode="create" triggerLabel="Record an expense" />}
            />
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th className="hidden md:table-cell">Description</th>
                    <th className="cell-right">Amount</th>
                    <th className="hidden lg:table-cell">Payment method</th>
                    <th className="cell-right hidden sm:table-cell">INR equivalent</th>
                    <th className="cell-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((expense) => (
                    <tr key={expense.id}>
                      <td className="cell-nowrap text-xs text-ink-soft">
                        {formatDate(expense.occurred_at)}
                      </td>
                      <td>
                        <Badge tone="neutral">{expense.category}</Badge>
                      </td>
                      <td className="hidden max-w-[220px] md:table-cell">
                        <span className="block truncate text-xs text-ink-soft">
                          {expense.description || "—"}
                        </span>
                      </td>
                      <td className="cell-right cell-nowrap nums text-sm font-semibold text-ink">
                        {formatMoney(expense.amount_minor, expense.currency, precision)}
                      </td>
                      <td className="hidden text-xs text-ink-soft lg:table-cell">
                        {expense.payment_method || "Cash"}
                      </td>
                      <td className="cell-right nums hidden text-sm text-ink-soft sm:table-cell">
                        {formatInr(expense.inr_equivalent_minor, precision)}
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          <ExpenseDialog
                            mode="edit"
                            expense={{
                              id: expense.id,
                              category: expense.category,
                              amountMinor: expense.amount_minor,
                              currency: expense.currency,
                              paymentMethod: expense.payment_method || "Cash",
                              occurredAt: expense.occurred_at,
                              description: expense.description,
                            }}
                            triggerLabel=""
                            triggerVariant="ghost"
                          />
                          <DeleteExpenseButton expenseId={expense.id} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
