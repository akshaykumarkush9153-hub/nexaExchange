import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, Landmark, Wallet } from "lucide-react";
import { Badge, Button, Card, EmptyState, PageHeader, SectionHeading } from "@/components/ui/primitives";
import { DateFilter } from "@/components/ui/date-filter";
import { CashAdjustmentDialog } from "@/components/cash/cash-adjustment-dialog";
import { DeleteCashMovementButton } from "@/components/cash/delete-cash-movement-button";
import { requireUserWithSettings } from "@/lib/services/auth";
import { getCashAccounts, listCashMovements, type CashAccountSummary } from "@/lib/services/cash";
import { presetRange, formatKeyLabel } from "@/lib/dates";
import { formatCurrency, formatTime } from "@/lib/format";
import { isSupportedCurrency } from "@/lib/currencies";
import { PAGE_SIZE } from "@/lib/constants";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Cash management" };

type SearchParams = {
  currency?: string;
  range?: string;
  from?: string;
  to?: string;
  page?: string;
};

function AccountCard({ summary, precision }: { summary: CashAccountSummary; precision: number }) {
  const isNpr = summary.currency === "NPR";

  return (
    <Card className={cn("p-4 sm:p-5", isNpr ? "border-[#dfe9e2]" : "border-line")}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[0.66rem] font-bold uppercase tracking-[0.14em] text-ink-mute">
            {summary.currency} cash balance
          </p>
          <p className="nums mt-1.5 text-[1.65rem] font-extrabold tracking-tight text-ink">
            {formatCurrency(summary.currentBalance, summary.currency, precision)}
          </p>
        </div>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-mist text-brand-dark">
          {isNpr ? <Landmark size={17} /> : <Wallet size={17} />}
        </span>
      </div>
      <ul className="mt-4 space-y-1.5 border-t border-line-soft pt-3 text-xs">
        <li className="flex items-center justify-between">
          <span className="text-ink-soft">Opening balance</span>
          <span className="nums font-semibold text-ink">{formatCurrency(summary.openingMinor, summary.currency, precision)}</span>
        </li>
        <li className="flex items-center justify-between">
          <span className="text-ink-soft">Received from exchanges</span>
          <span className="nums font-semibold text-emerald-700">
            + {formatCurrency(summary.transactionIn, summary.currency, precision)}
          </span>
        </li>
        <li className="flex items-center justify-between">
          <span className="text-ink-soft">Manual cash added</span>
          <span className="nums font-semibold text-emerald-700">
            + {formatCurrency(summary.manualIn, summary.currency, precision)}
          </span>
        </li>
        <li className="flex items-center justify-between">
          <span className="text-ink-soft">Paid to customers</span>
          <span className="nums font-semibold text-rose-600">
            − {formatCurrency(summary.transactionOut, summary.currency, precision)}
          </span>
        </li>
        <li className="flex items-center justify-between">
          <span className="text-ink-soft">Manual cash withdrawn</span>
          <span className="nums font-semibold text-rose-600">
            − {formatCurrency(summary.manualOut, summary.currency, precision)}
          </span>
        </li>
        <li className="flex items-center justify-between border-t border-line-soft pt-2 text-[0.72rem] font-bold">
          <span className="text-ink">Opening + in − out</span>
          <span className="nums text-brand-dark">
            {formatCurrency(summary.currentBalance, summary.currency, precision)}
          </span>
        </li>
      </ul>
    </Card>
  );
}

export default async function CashPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user, settings } = await requireUserWithSettings();
  const params = await searchParams;
  const range = presetRange(params.range ?? "this-month", params.from, params.to);
  const currency =
    params.currency && isSupportedCurrency(params.currency.toUpperCase())
      ? params.currency.toUpperCase()
      : "all";
  const page = Math.max(Number(params.page) || 1, 1);

  const accounts = await getCashAccounts(user.id);
  const primaryAccounts = accounts.filter((account) => account.currency === "NPR" || account.currency === "INR");
  const otherAccounts = accounts.filter((account) => account.currency !== "NPR" && account.currency !== "INR");
  const currencyOptions = ["all", ...accounts.map((account) => account.currency)];
  const { rows, total } = await listCashMovements(user.id, {
    currency,
    fromKey: range.fromKey,
    toKey: range.toKey,
    page,
    pageSize: PAGE_SIZE,
  });
  const precision = settings.currency_precision;
  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);

  const baseQuery = (target: number, nextCurrency = currency) => {
    const sp = new URLSearchParams();
    sp.set("range", range.preset);
    if (range.preset === "custom") {
      sp.set("from", range.fromKey);
      sp.set("to", range.toKey);
    }
    if (nextCurrency !== "all") sp.set("currency", nextCurrency);
    if (target > 1) sp.set("page", String(target));
    return `/cash?${sp.toString()}`;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Cash management"
        title="Multi-currency cash balances"
        description="Track physical cash for NPR, INR and every supported currency separately from commission earnings. Balances change automatically with completed exchanges."
        actions={<CashAdjustmentDialog />}
      />

      <div className="grid gap-3 lg:grid-cols-2">
        {primaryAccounts.map((account) => (
          <AccountCard key={account.currency} summary={account} precision={precision} />
        ))}
      </div>

      {otherAccounts.length > 0 ? (
        <div className="space-y-2.5">
          <SectionHeading
            title="Other currency accounts"
            subtitle="Ledger balances for currencies other than NPR and INR"
            action={
              <Link
                href="/settings"
                className="flex items-center gap-1 text-xs font-bold text-brand-dark hover:underline"
              >
                Opening balances <ArrowRight size={13} />
              </Link>
            }
          />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {otherAccounts.map((account) => (
              <AccountCard key={account.currency} summary={account} precision={precision} />
            ))}
          </div>
        </div>
      ) : null}

      <div className="rounded-xl border border-line bg-white px-4 py-3 text-xs leading-relaxed text-ink-soft">
        <span className="font-bold text-ink">Commission vs cash:</span> commission is business earnings recorded on
        completed exchanges. Cash balances reflect physical money in hand and are tracked independently. Use{" "}
        <Link href="/settings" className="font-bold text-brand-dark hover:underline">
          Settings → Other currency accounts
        </Link>{" "}
        to set opening balances for any supported currency.
      </div>

      <Suspense fallback={<div className="h-9 animate-pulse rounded-xl bg-[#e6ece7]" />}>
        <DateFilter preset={range.preset} fromKey={range.fromKey} toKey={range.toKey} basePath="/cash" />
      </Suspense>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-1 pt-4 sm:px-5">
          <SectionHeading title="Cash movement history" subtitle={`${range.label} · ${total} movement${total === 1 ? "" : "s"}`} />
          <div className="flex flex-wrap items-center gap-1">
            {currencyOptions.map((value) => (
              <Link key={value} href={baseQuery(1, value)}>
                <span
                  className={cn(
                    "inline-flex h-8 items-center rounded-full border px-3 text-[0.7rem] font-bold transition",
                    currency === value
                      ? "border-brand bg-brand text-white"
                      : "border-line bg-white text-ink-soft hover:border-[#c8d6cd]"
                  )}
                >
                  {value === "all" ? "All currencies" : value}
                </span>
              </Link>
            ))}
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={<Wallet size={19} />}
            title="No cash movements in this range"
            description="Completed exchanges and manual adjustments appear here automatically."
          />
        ) : (
          <>
            <div className="mt-3 overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Source</th>
                    <th className="hidden md:table-cell">Reason</th>
                    <th className="cell-right">Amount</th>
                    <th className="cell-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((movement) => (
                    <tr key={movement.id}>
                      <td className="cell-nowrap">
                        <span className="block text-xs font-semibold text-ink">
                          {formatKeyLabel(movement.day_key)}
                        </span>
                        <span className="block text-[0.68rem] text-ink-mute">
                          {formatTime(movement.occurred_at)}
                        </span>
                      </td>
                      <td>
                        <Badge tone={movement.direction === "in" ? "brand" : "rose"}>
                          {movement.currency} {movement.direction === "in" ? "in" : "out"}
                        </Badge>
                      </td>
                      <td>
                        {movement.source === "transaction" && movement.transaction_id ? (
                          <Link
                            href={`/transactions/${movement.transaction_id}`}
                            className="text-xs font-semibold text-brand-dark hover:underline"
                          >
                            Exchange
                          </Link>
                        ) : (
                          <span className="text-xs text-ink-soft">Manual</span>
                        )}
                      </td>
                      <td className="hidden max-w-[240px] md:table-cell">
                        <span className="block truncate text-xs text-ink-soft">
                          {movement.source === "transaction" && movement.customer_name
                            ? `${movement.reason} · ${movement.customer_name}`
                            : movement.reason}
                        </span>
                        {movement.notes ? (
                          <span className="block truncate text-[0.66rem] text-ink-mute">{movement.notes}</span>
                        ) : null}
                      </td>
                      <td
                        className={cn(
                          "cell-right nums text-sm font-bold",
                          movement.direction === "in" ? "text-emerald-700" : "text-rose-600"
                        )}
                      >
                        {movement.direction === "in" ? "+" : "−"}
                        {formatCurrency(movement.amount_minor, movement.currency, precision)}
                      </td>
                      <td className="cell-right">
                        {movement.source === "manual" ? (
                          <DeleteCashMovementButton movementId={movement.id} />
                        ) : (
                          <span className="text-[0.68rem] text-ink-mute">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft px-4 py-3">
              <p className="text-xs text-ink-mute">
                Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
              </p>
              <div className="flex items-center gap-1.5">
                {page > 1 ? (
                  <Link href={baseQuery(page - 1)}>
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
                  <Link href={baseQuery(page + 1)}>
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
