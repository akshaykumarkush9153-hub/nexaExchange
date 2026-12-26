import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, Plus, ReceiptText, Search } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";
import { DateFilter } from "@/components/ui/date-filter";
import { ExportButtons, type ExportTable } from "@/components/ui/export-buttons";
import { DeleteTransactionButton } from "@/components/transactions/delete-transaction-button";
import { requireUserWithSettings } from "@/lib/services/auth";
import { listTransactions, type TransactionSort } from "@/lib/services/transactions";
import { presetRange } from "@/lib/dates";
import { formatCurrency, formatDateTime, formatInr } from "@/lib/format";
import { formatPairRate } from "@/lib/rates";
import { transactionDisplay } from "@/lib/transaction-display";
import { PAGE_SIZE, TRANSACTION_STATUSES, TRANSACTION_STATUS_LABELS } from "@/lib/constants";
import type { TransactionStatus } from "@/lib/constants";
import { CURRENCY_CATALOG, isSupportedCurrency } from "@/lib/currencies";

export const metadata: Metadata = { title: "Transactions" };

type SearchParams = {
  q?: string;
  status?: string;
  currency?: string;
  sort?: string;
  range?: string;
  from?: string;
  to?: string;
  page?: string;
};

const SORT_LABELS: Record<TransactionSort, string> = {
  "date-desc": "Newest first",
  "date-asc": "Oldest first",
  "amount-desc": "Highest NPR amount",
  "amount-asc": "Lowest NPR amount",
  "profit-desc": "Highest commission",
  "profit-asc": "Lowest commission",
};

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { user, settings } = await requireUserWithSettings();
  const params = await searchParams;
  const range = presetRange(params.range ?? "this-month", params.from, params.to);
  const search = params.q?.trim() ?? "";
  const statusParam = params.status ?? "";
  const status: TransactionStatus | "all" = (TRANSACTION_STATUSES as readonly string[]).includes(statusParam)
    ? (statusParam as TransactionStatus)
    : "all";
  const currencyParam = (params.currency ?? "").trim().toUpperCase();
  const currency = isSupportedCurrency(currencyParam) ? currencyParam : "all";
  const sortKeys = Object.keys(SORT_LABELS) as TransactionSort[];
  const sortParam = params.sort ?? "";
  const sort: TransactionSort = sortKeys.includes(sortParam as TransactionSort)
    ? (sortParam as TransactionSort)
    : "date-desc";
  const page = Math.max(Number(params.page) || 1, 1);

  const filters = {
    search,
    status,
    currency: currency === "all" ? undefined : currency,
    fromKey: range.fromKey,
    toKey: range.toKey,
    sort,
  };
  const { rows, total } = await listTransactions(user.id, { ...filters, page, pageSize: PAGE_SIZE });
  const allRows = (await listTransactions(user.id, { ...filters, page: 1, pageSize: 1000 })).rows;
  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);

  const pageUrl = (target: number) => {
    const sp = new URLSearchParams();
    if (search) sp.set("q", search);
    if (status !== "all") sp.set("status", status);
    if (currency !== "all") sp.set("currency", currency);
    if (sort !== "date-desc") sp.set("sort", sort);
    sp.set("range", range.preset);
    if (range.preset === "custom") {
      sp.set("from", range.fromKey);
      sp.set("to", range.toKey);
    }
    if (target > 1) sp.set("page", String(target));
    return `/transactions?${sp.toString()}`;
  };

  const exportTables: ExportTable[] = [
    {
      title: "Transactions",
      columns: [
        { key: "id", label: "Transaction ID" },
        { key: "receipt", label: "Receipt No." },
        { key: "date", label: "Date & time" },
        { key: "customer", label: "Customer" },
        { key: "phone", label: "Phone" },
        { key: "pair", label: "Currency pair" },
        { key: "fromAmount", label: "Amount received", align: "right" },
        { key: "rate", label: "Market rate", align: "right" },
        { key: "customerRate", label: "Customer rate", align: "right" },
        { key: "method", label: "Commission method" },
        { key: "gross", label: "Gross (target)", align: "right" },
        { key: "commission", label: "Batta (target)", align: "right" },
        { key: "paid", label: "Paid (target)", align: "right" },
        { key: "commissionInr", label: "Batta INR value", align: "right" },
        { key: "status", label: "Status" },
        { key: "payment", label: "Payment" },
      ],
      rows: allRows.map((txn) => {
        const d = transactionDisplay(txn);
        return {
          id: txn.id,
          receipt: txn.receipt_no,
          date: formatDateTime(txn.occurred_at),
          customer: txn.customer_name || "Walk-in",
          phone: txn.customer_phone,
          pair: `${d.fromCurrency} → ${d.toCurrency}`,
          fromAmount: formatCurrency(d.fromMinor, d.fromCurrency, settings.currency_precision),
          rate: formatPairRate(d.marketRate),
          customerRate: formatPairRate(d.businessRate),
          method: d.commissionMethod === "percentage" ? `${d.commissionPercent}% deduction` : "Batta (rate spread)",
          gross: formatCurrency(d.grossToMinor, d.toCurrency, settings.currency_precision),
          commission: formatCurrency(d.commissionToMinor, d.toCurrency, settings.currency_precision),
          paid: formatCurrency(d.actualPaidToMinor, d.toCurrency, settings.currency_precision),
          commissionInr: formatInr(txn.commission_inr_minor, settings.currency_precision),
          status: TRANSACTION_STATUS_LABELS[txn.status],
          payment: txn.payment_method,
        };
      }),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Transactions"
        title="Exchange records"
        description="Search by customer, transaction ID or receipt number. Only completed exchanges count toward profit."
        actions={
          <>
            <ExportButtons
              title="Transactions"
              subtitle={`${range.label} · ${allRows.length} record${allRows.length === 1 ? "" : "s"}`}
              tables={exportTables}
              fileBase="nexaexchange-transactions"
            />
            <Link href="/exchange">
              <Button>
                <Plus size={15} /> New exchange
              </Button>
            </Link>
          </>
        }
      />

      <Suspense fallback={<div className="h-9 animate-pulse rounded-xl bg-[#e6ece7]" />}>
        <DateFilter preset={range.preset} fromKey={range.fromKey} toKey={range.toKey} basePath="/transactions" />
      </Suspense>

      <Card className="p-3.5">
        <form method="get" action="/transactions" className="flex flex-col gap-2 md:flex-row md:items-center">
          {range.preset ? <input type="hidden" name="range" value={range.preset} /> : null}
          {range.preset === "custom" ? (
            <>
              <input type="hidden" name="from" value={range.fromKey} />
              <input type="hidden" name="to" value={range.toKey} />
            </>
          ) : null}
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-mute" />
            <Input
              name="q"
              defaultValue={search}
              placeholder="Search customer, ID, receipt no. or phone"
              className="pl-9"
              aria-label="Search transactions"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 md:flex">
            <Select name="status" defaultValue={status} className="h-10 md:w-40" aria-label="Filter by status">
              <option value="all">All statuses</option>
              {TRANSACTION_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {TRANSACTION_STATUS_LABELS[value]}
                </option>
              ))}
            </Select>
            <Select name="currency" defaultValue={currency} className="h-10 md:w-36" aria-label="Filter by currency">
              <option value="all">All currencies</option>
              {CURRENCY_CATALOG.map((info) => (
                <option key={info.code} value={info.code}>
                  {info.code}
                </option>
              ))}
            </Select>
            <Select name="sort" defaultValue={sort} className="h-10 md:w-44" aria-label="Sort transactions">
              {(Object.keys(SORT_LABELS) as TransactionSort[]).map((value) => (
                <option key={value} value={value}>
                  {SORT_LABELS[value]}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="dark" className="flex-1 md:flex-none">
              Apply
            </Button>
            <Link href={`/transactions?range=${range.preset}`} className="contents">
              <Button type="button" variant="ghost" className="flex-1 md:flex-none">
                Reset
              </Button>
            </Link>
          </div>
        </form>
      </Card>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={<ReceiptText size={19} />}
            title="No transactions match this view"
            description="Try a wider date range, clear the search, or create a new exchange."
            action={
              <Link href="/exchange">
                <Button size="sm">New exchange</Button>
              </Link>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Transaction</th>
                    <th className="hidden md:table-cell">Customer</th>
                    <th>Pair</th>
                    <th className="cell-right">Received</th>
                    <th className="cell-right hidden lg:table-cell">Commission</th>
                    <th className="cell-right">Paid out</th>
                    <th>Status</th>
                    <th className="cell-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((txn) => {
                    const d = transactionDisplay(txn);
                    return (
                      <tr key={txn.id}>
                        <td>
                          <Link href={`/transactions/${txn.id}`} className="block">
                            <span className="nums block text-xs font-bold text-ink hover:text-brand-dark">
                              {txn.id}
                            </span>
                            <span className="block text-[0.7rem] text-ink-mute">
                              {formatDateTime(txn.occurred_at)}
                            </span>
                          </Link>
                        </td>
                        <td className="hidden md:table-cell">
                          <span className="block text-sm font-medium text-ink">
                            {txn.customer_name || "Walk-in"}
                          </span>
                          {txn.customer_phone ? (
                            <span className="block text-[0.7rem] text-ink-mute">{txn.customer_phone}</span>
                          ) : null}
                        </td>
                        <td className="cell-nowrap">
                          <span className="text-xs font-bold text-ink">{d.fromCurrency}</span>
                          <span className="mx-1 text-ink-mute">→</span>
                          <span className="text-xs font-bold text-ink">{d.toCurrency}</span>
                        </td>
                        <td className="cell-right nums text-sm text-ink-soft">
                          {formatCurrency(d.fromMinor, d.fromCurrency, settings.currency_precision)}
                        </td>
                        <td className="cell-right nums hidden text-sm text-ink-soft lg:table-cell">
                          <span className="block">
                            {formatCurrency(d.commissionToMinor, d.toCurrency, settings.currency_precision)}
                          </span>
                          <span className="block text-[0.65rem] font-semibold text-ink-mute">
                            {d.commissionMethod === "percentage" ? `${d.commissionPercent}% deduction` : "Batta"}
                          </span>
                        </td>
                        <td className="cell-right nums text-sm font-bold text-ink">
                          {formatCurrency(d.actualPaidToMinor, d.toCurrency, settings.currency_precision)}
                        </td>
                        <td>
                          <StatusBadge status={txn.status} />
                        </td>
                        <td>
                          <div className="flex items-center justify-end gap-1">
                            <Link href={`/transactions/${txn.id}`}>
                              <Button size="sm" variant="ghost">
                                View
                              </Button>
                            </Link>
                            <Link href={`/transactions/${txn.id}/receipt`} className="hidden sm:block">
                              <Button size="sm" variant="ghost">
                                Receipt
                              </Button>
                            </Link>
                            <DeleteTransactionButton transactionId={txn.id} label="" />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft px-4 py-3">
              <p className="text-xs text-ink-mute">
                {total === 0
                  ? "No records"
                  : `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} of ${total}`}
              </p>
              <div className="flex items-center gap-1.5">
                {page > 1 ? (
                  <Link href={pageUrl(page - 1)}>
                    <Button size="sm" variant="outline">
                      <ArrowLeft size={14} /> Previous
                    </Button>
                  </Link>
                ) : (
                  <Button size="sm" variant="outline" disabled>
                    <ArrowLeft size={14} /> Previous
                  </Button>
                )}
                <span className="nums px-1 text-xs font-semibold text-ink-soft">
                  {page} / {totalPages}
                </span>
                {page < totalPages ? (
                  <Link href={pageUrl(page + 1)}>
                    <Button size="sm" variant="outline">
                      Next <ArrowRight size={14} />
                    </Button>
                  </Link>
                ) : (
                  <Button size="sm" variant="outline" disabled>
                    Next <ArrowRight size={14} />
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
