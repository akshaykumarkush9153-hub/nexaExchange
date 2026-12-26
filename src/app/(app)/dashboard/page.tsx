import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CircleDollarSign,
  Clock,
  Globe2,
  Landmark,
  Percent,
  ReceiptText,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Delta,
  EmptyState,
  SectionHeading,
  StatCard,
  StatusBadge,
} from "@/components/ui/primitives";
import { DateFilter } from "@/components/ui/date-filter";
import {
  CashBalanceChart,
  CommissionLineChart,
  CurrencyFlowChart,
  MonthlyProfitChart,
  NprVolumeChart,
  ProfitTrendChart,
  YearlyProfitChart,
} from "@/components/ui/charts";
import { formatCurrency, formatDateTime, formatInr, formatNpr, formatNumber } from "@/lib/format";
import { formatPairRate, rateDeltaPct } from "@/lib/rates";
import { transactionDisplay } from "@/lib/transaction-display";
import { presetRange } from "@/lib/dates";
import { getDashboardData } from "@/lib/services/queries";
import { requireUserWithSettings } from "@/lib/services/auth";

type SearchParams = { range?: string; from?: string; to?: string };

const FEATURED_CODES = ["USD", "EUR", "GBP", "AED", "SAR", "INR"];

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kathmandu",
      hour: "2-digit",
      hour12: false,
    }).format(new Date())
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function profitDelta(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function pctDelta(customRate: string, marketRate: string | null): string | null {
  if (!marketRate) return null;
  const pct = rateDeltaPct(customRate, marketRate);
  if (pct === null || pct === 0) return null;
  return `${pct > 0 ? "+" : ""}${pct.toFixed(2)}%`;
}

function statusDot(connected: boolean): string {
  return connected
    ? "h-1.5 w-1.5 rounded-full bg-[#7deebb] shadow-[0_0_0_3px_rgba(125,238,187,0.25)]"
    : "h-1.5 w-1.5 rounded-full bg-amber-300";
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user, settings } = await requireUserWithSettings();
  const params = await searchParams;
  const range = presetRange(params.range, params.from, params.to);
  const data = await getDashboardData(user.id, range.fromKey, range.toKey);
  const firstName = user.name.split(/\s+/)[0] ?? user.name;
  const monthDelta = profitDelta(data.profit.currentMonth.netMinor, data.profit.previousMonth.netMinor);
  const featuredRates = FEATURED_CODES.map((code) =>
    data.rates.cards.find((card) => card.code === code)
  ).filter((card): card is NonNullable<typeof card> => Boolean(card));

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl border border-[#0b4b38] bg-gradient-to-br from-[#08402F] via-[#063528] to-[#042219] p-5 text-white shadow-lift sm:p-6">
        <div
          className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-emerald-300/15 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-[#5ddfab]/10 blur-3xl"
          aria-hidden
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-emerald-100/75">
              <Globe2 size={13} /> Dashboard · {greeting()}
            </p>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
              Welcome back, {firstName}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-emerald-50/70">
              Your daily exchange performance, commission, profit and cash position at a glance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/exchange"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#9AF0C8] to-[#5ddfab] px-4 text-sm font-extrabold text-[#04241c] shadow-[0_12px_24px_-14px_rgba(154,240,200,0.9)] transition hover:brightness-[1.04]"
            >
              New exchange <ArrowRight size={15} />
            </Link>
            <Link
              href="/transactions"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              All transactions
            </Link>
          </div>
        </div>
        <div className="relative mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-white/10 pt-3.5 text-xs text-emerald-50/70">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-100">
            <span
              className={statusDot(data.rates.status.connected)}
            />
            {data.rates.status.connected
              ? `Live market rates · ${data.rates.status.source}`
              : "Reference rates saved — provider unavailable"}
          </span>
          {data.rates.status.lastUpdated ? (
            <span>Updated {formatDateTime(data.rates.status.lastUpdated)}</span>
          ) : null}
          <Link
            href="/rates"
            className="ml-auto inline-flex items-center gap-1 font-bold text-[#9AF0C8] hover:underline"
          >
            Global exchange rates <ArrowUpRight size={13} />
          </Link>
        </div>
      </section>

      <Suspense fallback={<div className="h-9 animate-pulse rounded-xl bg-[#e6ece7]" />}>
        <DateFilter preset={range.preset} fromKey={range.fromKey} toKey={range.toKey} basePath="/dashboard" />
      </Suspense>

      <section className="space-y-2.5">
        <SectionHeading title="Selected period" subtitle={range.label} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <StatCard
            label="Transactions"
            value={formatNumber(data.totals.count)}
            hint="Completed exchanges"
            icon={<ReceiptText size={17} />}
          />
          <StatCard
            label="NPR received"
            value={formatNpr(data.totals.nprMinor)}
            hint="Total NPR collected"
            icon={<Banknote size={17} />}
          />
          <StatCard
            label="Gross INR"
            value={formatInr(data.totals.grossInrMinor)}
            hint="Before commission"
            icon={<CircleDollarSign size={17} />}
          />
          <StatCard
            label="Commission earned"
            value={formatInr(data.totals.commissionInrMinor)}
            hint="Gross commission"
            variant="brand"
            icon={<Percent size={17} />}
          />
          <StatCard
            label="INR paid"
            value={formatInr(data.totals.paidInrMinor)}
            hint="Paid to customers"
            icon={<Wallet size={17} />}
          />
        </div>
      </section>

      <section className="space-y-2.5">
        <SectionHeading
          title="Today at a glance"
          subtitle={`Daily numbers for ${data.today.dayKey} — independent of the selected period`}
          action={
            <Link
              href="/closing"
              className="flex items-center gap-1 text-xs font-bold text-brand-dark hover:underline"
            >
              Daily closing <ArrowRight size={13} />
            </Link>
          }
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Today's commission"
            value={formatInr(data.today.commissionInrMinor)}
            hint="From completed exchanges today"
            icon={<Percent size={17} />}
          />
          <StatCard
            label="Today's expenses"
            value={formatInr(data.today.expenseInrMinor)}
            hint="Recorded today"
            icon={<TrendingDown size={17} />}
          />
          <StatCard
            label="Today's net profit"
            value={formatInr(data.today.netMinor)}
            hint="Commission − expenses"
            variant={data.today.netMinor >= 0 ? "brand" : "dark"}
            icon={<TrendingUp size={17} />}
          />
          <StatCard
            label="Pending transactions"
            value={formatNumber(data.today.pendingCount)}
            hint={
              data.today.pendingCount > 0
                ? `${formatInr(data.today.pendingPayableInrMinor)} payable · ${data.today.partiallyPaidCount} partially paid`
                : data.today.partiallyPaidCount > 0
                  ? `${data.today.partiallyPaidCount} partially paid`
                  : "All settled"
            }
            icon={<Clock size={17} />}
          />
        </div>
      </section>

      <section className="space-y-2.5">
        <SectionHeading title="Profit & cash position" subtitle="Always calculated from completed transactions" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <StatCard
            label="Current month profit"
            value={formatInr(data.profit.currentMonth.netMinor)}
            hint={
              <span className="flex items-center gap-1.5">
                {data.profit.currentMonth.label}
                {monthDelta !== null ? <Delta value={monthDelta} /> : null}
              </span>
            }
            variant="brand"
            icon={<TrendingUp size={17} />}
          />
          <StatCard
            label="Previous month profit"
            value={formatInr(data.profit.previousMonth.netMinor)}
            hint={data.profit.previousMonth.label}
          />
          <StatCard
            label="Lifetime profit"
            value={formatInr(data.profit.lifetime.netMinor)}
            hint="Commission − expenses"
            variant="dark"
          />
          <StatCard
            label="Available INR cash"
            value={formatInr(data.cash.inr.currentBalance)}
            hint="Opening + in − out"
            compact
          />
          <StatCard
            label="Available NPR cash"
            value={formatNpr(data.cash.npr.currentBalance)}
            hint="Opening + in − out"
            icon={<Landmark size={17} />}
            compact
          />
        </div>
      </section>

      <section className="space-y-2.5">
        <SectionHeading
          title="Currency market overview"
          subtitle="Indicative market reference rates in NPR per 1 unit — custom business rates are shown separately"
          action={
            <Link
              href="/rates"
              className="flex items-center gap-1 text-xs font-bold text-brand-dark hover:underline"
            >
              All rates <ArrowRight size={13} />
            </Link>
          }
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {featuredRates.map((card) => (
            <Link
              key={card.code}
              href={card.code === "NPR" ? "/rates" : `/exchange?from=NPR&to=${card.code}`}
              className="group rounded-2xl border border-line bg-white p-3.5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-[#bfe8d4] hover:shadow-lift"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-2xl" aria-hidden>
                  {card.flag}
                </span>
                {card.isCustom ? (
                  <Badge tone="brand">Custom</Badge>
                ) : (
                  <span className="text-[0.65rem] font-bold uppercase tracking-wide text-ink-mute">
                    {card.code}
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm font-extrabold tracking-tight text-ink">{card.code}</p>
              <p className="truncate text-[0.68rem] text-ink-mute">{card.name}</p>
              <p className="nums mt-2 text-[0.82rem] font-bold text-ink">
                {card.code === "NPR"
                  ? "1 NPR = base"
                  : card.marketRate
                    ? `1 ${card.code} = NPR ${formatPairRate(card.marketRate)}`
                    : "—"}
              </p>
              {card.customRate && card.code !== "NPR" ? (
                <p className="nums mt-0.5 text-[0.68rem] font-semibold text-brand-dark">
                  Custom NPR {formatPairRate(card.customRate)}
                </p>
              ) : (
                <p className="mt-0.5 text-[0.68rem] text-ink-mute">
                  {card.code === "NPR" ? "Home currency" : "Market rate"}
                </p>
              )}
            </Link>
          ))}
        </div>
      </section>

      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-4 sm:px-5">
          <SectionHeading
            title="Recently updated exchange rates"
            subtitle={
              data.rates.status.lastUpdated
                ? `Updated ${formatDateTime(data.rates.status.lastUpdated)} · ${data.rates.status.source}`
                : "Market reference rates not fetched yet"
            }
            action={
              <Link
                href="/rates/history"
                className="flex items-center gap-1 text-xs font-bold text-brand-dark hover:underline"
              >
                Rate history <ArrowRight size={13} />
              </Link>
            }
          />
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Currency</th>
                <th className="cell-right">Market rate (NPR per 1)</th>
                <th className="cell-right">Custom business rate</th>
                <th className="cell-right hidden sm:table-cell">Difference</th>
                <th className="hidden md:table-cell">Last updated</th>
              </tr>
            </thead>
            <tbody>
              {featuredRates.map((card) => {
                const delta =
                  card.customRate && card.marketRate ? pctDelta(card.customRate, card.marketRate) : null;
                return (
                  <tr key={card.code}>
                    <td>
                      <span className="flex items-center gap-2.5">
                        <span className="text-lg" aria-hidden>
                          {card.flag}
                        </span>
                        <span>
                          <span className="block text-xs font-bold text-ink">NPR → {card.code}</span>
                          <span className="block text-[0.7rem] text-ink-mute">{card.country}</span>
                        </span>
                      </span>
                    </td>
                    <td className="cell-right nums text-xs font-semibold text-ink">
                      {card.code === "NPR"
                        ? "1"
                        : card.marketRate
                          ? formatPairRate(card.marketRate)
                          : "—"}
                    </td>
                    <td className="cell-right nums text-xs">
                      {card.customRate ? (
                        <span className="font-bold text-brand-dark">{formatPairRate(card.customRate)}</span>
                      ) : (
                        <span className="text-ink-mute">Market</span>
                      )}
                    </td>
                    <td className="cell-right nums hidden text-xs sm:table-cell">
                      {delta ? (
                        <span className="font-semibold text-amber-700">{delta}</span>
                      ) : (
                        <span className="text-ink-mute">—</span>
                      )}
                    </td>
                    <td className="cell-nowrap hidden text-[0.7rem] text-ink-mute md:table-cell">
                      {card.lastUpdated ? formatDateTime(card.lastUpdated) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <ProfitTrendChart data={data.daily} />
        <NprVolumeChart data={data.daily} />
        <CommissionLineChart data={data.daily} />
        <MonthlyProfitChart data={data.months} />
        <CurrencyFlowChart data={data.currencyFlow} />
        <CashBalanceChart data={data.cashSeries} />
      </div>

      <YearlyProfitChart data={data.years} />

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-4 sm:px-5">
          <SectionHeading
            title="Recent transactions"
            subtitle="Latest activity across your business"
            action={
              <Link
                href="/transactions"
                className="flex items-center gap-1 text-xs font-bold text-brand-dark hover:underline"
              >
                View all <ArrowRight size={13} />
              </Link>
            }
          />
        </div>
        {data.recent.length === 0 ? (
          <EmptyState
            icon={<ReceiptText size={19} />}
            title="No transactions yet"
            description="Create your first exchange to see activity, profit and cash balances update."
            action={
              <Link href="/exchange">
                <Button size="sm">New exchange</Button>
              </Link>
            }
          />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Transaction</th>
                  <th className="hidden sm:table-cell">Customer</th>
                  <th>Pair</th>
                  <th className="cell-right">Received</th>
                  <th className="cell-right">Paid out</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((txn) => {
                  const d = transactionDisplay(txn);
                  return (
                    <tr key={txn.id}>
                      <td>
                        <Link href={`/transactions/${txn.id}`} className="block">
                          <span className="block text-xs font-bold text-ink hover:text-brand-dark">{txn.id}</span>
                          <span className="block text-[0.7rem] text-ink-mute">
                            {formatDateTime(txn.occurred_at)}
                          </span>
                        </Link>
                      </td>
                      <td className="hidden sm:table-cell">
                        <span className="text-sm font-medium text-ink">{txn.customer_name || "Walk-in"}</span>
                      </td>
                      <td className="cell-nowrap">
                        <span className="text-xs font-bold text-ink">
                          {d.fromCurrency} → {d.toCurrency}
                        </span>
                      </td>
                      <td className="cell-right nums text-sm text-ink-soft">
                        {formatCurrency(d.fromMinor, d.fromCurrency, settings.currency_precision)}
                      </td>
                      <td className="cell-right nums text-sm font-bold text-ink">
                        {formatCurrency(d.actualPaidToMinor, d.toCurrency, settings.currency_precision)}
                      </td>
                      <td>
                        <StatusBadge status={txn.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
