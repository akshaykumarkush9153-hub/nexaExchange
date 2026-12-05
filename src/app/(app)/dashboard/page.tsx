import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRight,
  Banknote,
  CircleDollarSign,
  Landmark,
  Percent,
  ReceiptText,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Button,
  Card,
  Delta,
  EmptyState,
  PageHeader,
  SectionHeading,
  StatCard,
  StatusBadge,
} from "@/components/ui/primitives";
import { DateFilter } from "@/components/ui/date-filter";
import {
  CommissionLineChart,
  MonthlyProfitChart,
  NprVolumeChart,
  ProfitTrendChart,
  YearlyProfitChart,
} from "@/components/ui/charts";
import { formatDateTime, formatInr, formatNpr, formatNumber } from "@/lib/format";
import { presetRange } from "@/lib/dates";
import { getDashboardData } from "@/lib/services/queries";
import { requireUserWithSettings } from "@/lib/services/auth";

type SearchParams = { range?: string; from?: string; to?: string };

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

export default async function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user } = await requireUserWithSettings();
  const params = await searchParams;
  const range = presetRange(params.range, params.from, params.to);
  const data = getDashboardData(user.id, range.fromKey, range.toKey);
  const firstName = user.name.split(/\s+/)[0] ?? user.name;
  const monthDelta = profitDelta(data.profit.currentMonth.netMinor, data.profit.previousMonth.netMinor);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Dashboard"
        title={`${greeting()}, ${firstName}`}
        description="Your daily exchange performance, commission, profit and cash position at a glance."
        actions={
          <>
            <Link href="/exchange">
              <Button size="md">
                New exchange <ArrowRight size={15} />
              </Button>
            </Link>
            <Link href="/transactions">
              <Button size="md" variant="outline">
                All transactions
              </Button>
            </Link>
          </>
        }
      />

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

      <div className="grid gap-4 xl:grid-cols-2">
        <ProfitTrendChart data={data.daily} />
        <NprVolumeChart data={data.daily} />
        <CommissionLineChart data={data.daily} />
        <MonthlyProfitChart data={data.months} />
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
                  <th className="cell-right">NPR</th>
                  <th className="cell-right">Paid INR</th>
                  <th className="cell-right hidden md:table-cell">Commission</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((txn) => (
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
                    <td className="cell-right nums text-sm text-ink-soft">{formatNpr(txn.npr_minor)}</td>
                    <td className="cell-right nums text-sm font-bold text-ink">{formatInr(txn.final_payable_minor)}</td>
                    <td className="cell-right nums hidden text-sm text-ink-soft md:table-cell">
                      {formatInr(txn.commission_inr_minor)}
                    </td>
                    <td>
                      <StatusBadge status={txn.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
