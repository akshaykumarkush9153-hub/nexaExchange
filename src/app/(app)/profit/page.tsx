import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, TrendingUp } from "lucide-react";
import { Button, Card, PageHeader, SectionHeading, StatCard } from "@/components/ui/primitives";
import { ExportButtons, type ExportTable } from "@/components/ui/export-buttons";
import { MonthlyProfitChart, ProfitTrendChart } from "@/components/ui/charts";
import { requireUserWithSettings } from "@/lib/services/auth";
import {
  getAvailableYears,
  getMonthDetail,
  getProfitSnapshot,
  getYearMonths,
} from "@/lib/services/queries";
import { todayKey } from "@/lib/dates";
import { formatInr, formatNpr, formatNumber } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Monthly profit" };

type SearchParams = { year?: string; month?: string };

export default async function ProfitPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user, settings } = await requireUserWithSettings();
  const params = await searchParams;
  const today = todayKey();
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));

  const availableYears = await getAvailableYears(user.id);
  const requestedYear = Number(params.year);
  const year = availableYears.includes(requestedYear) ? requestedYear : currentYear;
  const requestedMonth = Number(params.month);
  const month =
    requestedMonth >= 1 && requestedMonth <= 12
      ? requestedMonth
      : year === currentYear
        ? currentMonth
        : 1;

  const months = await getYearMonths(user.id, year);
  const previousYearMonths = await getYearMonths(user.id, year - 1);
  const detail = await getMonthDetail(user.id, year, month);
  const snapshot = await getProfitSnapshot(user.id);
  const precision = settings.currency_precision;

  const yearTotals = months.reduce(
    (acc, item) => ({
      count: acc.count + item.count,
      nprMinor: acc.nprMinor + item.nprMinor,
      commissionInrMinor: acc.commissionInrMinor + item.commissionInrMinor,
      expenseInrMinor: acc.expenseInrMinor + item.expenseInrMinor,
      netMinor: acc.netMinor + item.netMinor,
    }),
    { count: 0, nprMinor: 0, commissionInrMinor: 0, expenseInrMinor: 0, netMinor: 0 }
  );
  const previousYearNet = previousYearMonths.reduce((sum, item) => sum + item.netMinor, 0);
  const bestMonth = months.reduce((best, item) => (item.netMinor > best.netMinor ? item : best), months[0]);
  const selected = months[month - 1];

  const yearTable: ExportTable = {
    title: `Year summary ${year}`,
    columns: [
      { key: "month", label: "Month" },
      { key: "count", label: "Transactions", align: "right" },
      { key: "npr", label: "NPR exchanged", align: "right" },
      { key: "commission", label: "Commission INR", align: "right" },
      { key: "expenses", label: "Expenses INR", align: "right" },
      { key: "net", label: "Net profit INR", align: "right" },
    ],
    rows: months.map((item) => ({
      month: item.monthKey,
      count: item.count,
      npr: formatNpr(item.nprMinor, precision),
      commission: formatInr(item.commissionInrMinor, precision),
      expenses: formatInr(item.expenseInrMinor, precision),
      net: formatInr(item.netMinor, precision),
    })),
  };

  const monthTable: ExportTable = {
    title: `Daily statement — ${selected.monthKey}`,
    columns: [
      { key: "date", label: "Date" },
      { key: "count", label: "Transactions", align: "right" },
      { key: "npr", label: "NPR exchanged", align: "right" },
      { key: "commission", label: "Commission INR", align: "right" },
      { key: "expenses", label: "Expenses INR", align: "right" },
      { key: "net", label: "Net profit INR", align: "right" },
    ],
    rows: detail.days.map((day) => ({
      date: day.dayKey,
      count: day.count,
      npr: formatNpr(day.nprMinor, precision),
      commission: formatInr(day.commissionInrMinor, precision),
      expenses: formatInr(day.expenseInrMinor, precision),
      net: formatInr(day.netMinor, precision),
    })),
  };

  const activeDays = detail.days.filter((day) => day.count > 0 || day.expenseInrMinor > 0);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Monthly profit"
        title="Profit management"
        description="Commission, operating expenses and net business profit for every month. Only completed exchanges count."
        actions={
          <ExportButtons
            title={`Profit statement ${year}`}
            subtitle={`Net business profit ${formatInr(yearTotals.netMinor, precision)}`}
            tables={[yearTable, monthTable]}
            fileBase={`nexaexchange-profit-${year}`}
          />
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {availableYears.slice(0, 6).map((value) => (
            <Link
              key={value}
              href={`/profit?year=${value}`}
              className={cn(
                "nums rounded-full border px-3.5 py-1.5 text-xs font-bold transition",
                value === year
                  ? "border-brand bg-brand text-white"
                  : "border-line bg-white text-ink-soft hover:border-[#c8d6cd]"
              )}
            >
              {value}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <Link href={`/profit?year=${year - 1}&month=${month}`}>
            <Button size="sm" variant="outline" aria-label={`Previous year ${year - 1}`}>
              <ArrowLeft size={14} />
            </Button>
          </Link>
          <span className="nums text-xs font-bold text-ink-soft">{year}</span>
          <Link href={`/profit?year=${year + 1}&month=${month}`}>
            <Button size="sm" variant="outline" aria-label={`Next year ${year + 1}`}>
              <ArrowRight size={14} />
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          label={`Net profit ${year}`}
          value={formatInr(yearTotals.netMinor, precision)}
          hint={`Best month: ${bestMonth.label}`}
          variant="brand"
          icon={<TrendingUp size={17} />}
        />
        <StatCard label={`Commission ${year}`} value={formatInr(yearTotals.commissionInrMinor, precision)} hint={`${formatNumber(yearTotals.count)} completed`} />
        <StatCard label={`Expenses ${year}`} value={formatInr(yearTotals.expenseInrMinor, precision)} hint="Operating expenses" />
        <StatCard label="Selected month" value={formatInr(selected.netMinor, precision)} hint={selected.monthKey} />
        <StatCard label={`${year - 1} net profit`} value={formatInr(previousYearNet, precision)} hint="Previous year comparison" />
      </div>

      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-4 sm:px-5">
          <SectionHeading
            title={`${year} monthly breakdown`}
            subtitle="Select a month to see its daily and weekly profit detail"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Month</th>
                <th className="cell-right">Transactions</th>
                <th className="cell-right hidden sm:table-cell">NPR exchanged</th>
                <th className="cell-right">Commission</th>
                <th className="cell-right hidden md:table-cell">Expenses</th>
                <th className="cell-right">Net profit</th>
              </tr>
            </thead>
            <tbody>
              {months.map((item) => (
                <tr key={item.monthKey} className={item.month === month ? "bg-brand-mist/50" : undefined}>
                  <td>
                    <Link
                      href={`/profit?year=${year}&month=${item.month}`}
                      className={cn(
                        "text-sm font-bold hover:text-brand-dark",
                        item.month === month ? "text-brand-dark" : "text-ink"
                      )}
                    >
                      {item.label}
                    </Link>
                  </td>
                  <td className="cell-right nums text-sm text-ink-soft">{item.count}</td>
                  <td className="cell-right nums hidden text-sm text-ink-soft sm:table-cell">
                    {formatNpr(item.nprMinor, precision)}
                  </td>
                  <td className="cell-right nums text-sm text-ink">{formatInr(item.commissionInrMinor, precision)}</td>
                  <td className="cell-right nums hidden text-sm text-ink-soft md:table-cell">
                    {formatInr(item.expenseInrMinor, precision)}
                  </td>
                  <td
                    className={cn(
                      "cell-right nums text-sm font-bold",
                      item.netMinor >= 0 ? "text-emerald-700" : "text-rose-600"
                    )}
                  >
                    {formatInr(item.netMinor, precision)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[#f8faf8]">
                <td className="border-t border-line px-3.5 py-2.5 text-xs font-bold uppercase tracking-wide text-ink">
                  Total {year}
                </td>
                <td className="cell-right nums border-t border-line px-3.5 py-2.5 text-sm font-bold">
                  {yearTotals.count}
                </td>
                <td className="cell-right nums hidden border-t border-line px-3.5 py-2.5 text-sm font-bold sm:table-cell">
                  {formatNpr(yearTotals.nprMinor, precision)}
                </td>
                <td className="cell-right nums border-t border-line px-3.5 py-2.5 text-sm font-bold">
                  {formatInr(yearTotals.commissionInrMinor, precision)}
                </td>
                <td className="cell-right nums hidden border-t border-line px-3.5 py-2.5 text-sm font-bold md:table-cell">
                  {formatInr(yearTotals.expenseInrMinor, precision)}
                </td>
                <td className="cell-right nums border-t border-line px-3.5 py-2.5 text-sm font-extrabold text-brand-dark">
                  {formatInr(yearTotals.netMinor, precision)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <MonthlyProfitChart data={months} />
        <ProfitTrendChart
          data={detail.days.map((day) => ({
            label: day.label,
            nprMinor: day.nprMinor,
            grossInrMinor: day.grossInrMinor,
            commissionInrMinor: day.commissionInrMinor,
            paidInrMinor: day.paidInrMinor,
          }))}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="px-4 pb-1 pt-4 sm:px-5">
            <SectionHeading
              title={`${selected.monthKey} daily detail`}
              subtitle="Days with exchanges or expenses"
              action={
                <span className="nums text-xs font-semibold text-ink-mute">
                  Net {formatInr(selected.netMinor, precision)}
                </span>
              }
            />
          </div>
          {activeDays.length === 0 ? (
            <p className="px-5 py-10 text-center text-xs text-ink-mute">No exchanges or expenses in this month.</p>
          ) : (
            <div className="mt-3 max-h-[420px] overflow-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="cell-right">Txns</th>
                    <th className="cell-right">Commission</th>
                    <th className="cell-right">Expenses</th>
                    <th className="cell-right">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {activeDays.map((day) => (
                    <tr key={day.dayKey}>
                      <td className="cell-nowrap text-xs font-semibold text-ink">{day.label}</td>
                      <td className="cell-right nums text-xs text-ink-soft">{day.count}</td>
                      <td className="cell-right nums text-xs text-ink">{formatInr(day.commissionInrMinor, precision)}</td>
                      <td className="cell-right nums text-xs text-ink-soft">
                        {formatInr(day.expenseInrMinor, precision)}
                      </td>
                      <td className="cell-right nums text-xs font-bold text-ink">{formatInr(day.netMinor, precision)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="px-4 pb-1 pt-4 sm:px-5">
            <SectionHeading title="Weekly breakdown" subtitle={`Week-by-week view of ${selected.monthKey}`} />
          </div>
          <div className="mt-3 max-h-[420px] overflow-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Week</th>
                  <th className="cell-right">Txns</th>
                  <th className="cell-right">Gross INR</th>
                  <th className="cell-right">Commission</th>
                  <th className="cell-right">Net</th>
                </tr>
              </thead>
              <tbody>
                {detail.weeks.map((week) => (
                  <tr key={week.weekKey}>
                    <td className="cell-nowrap text-xs font-semibold text-ink">{week.label}</td>
                    <td className="cell-right nums text-xs text-ink-soft">{week.count}</td>
                    <td className="cell-right nums text-xs text-ink-soft">
                      {formatInr(week.grossInrMinor, precision)}
                    </td>
                    <td className="cell-right nums text-xs text-ink">
                      {formatInr(week.commissionInrMinor, precision)}
                    </td>
                    <td className="cell-right nums text-xs font-bold text-ink">{formatInr(week.netMinor, precision)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card className="p-4 sm:p-5">
        <SectionHeading
          title="Profit formula"
          subtitle="Gross commission earnings − operating expenses = net business profit"
        />
        <div className="mt-3 grid gap-2.5 text-sm sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-[#f8faf8] px-3.5 py-3">
            <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">Gross commission</p>
            <p className="nums mt-1 text-base font-bold text-ink">{formatInr(selected.commissionInrMinor, precision)}</p>
          </div>
          <div className="rounded-xl border border-line bg-[#f8faf8] px-3.5 py-3">
            <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">Operating expenses</p>
            <p className="nums mt-1 text-base font-bold text-ink">− {formatInr(selected.expenseInrMinor, precision)}</p>
          </div>
          <div className="rounded-xl border border-[#c9ecdc] bg-brand-mist px-3.5 py-3">
            <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-brand-dark/70">Net business profit</p>
            <p className="nums mt-1 text-base font-extrabold text-brand-dark">{formatInr(selected.netMinor, precision)}</p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-mute">
          Lifetime net profit to date: {formatInr(snapshot.lifetime.netMinor, precision)} · NPR expenses are converted
          to INR at your current default exchange rate for comparison.
        </p>
      </Card>
    </div>
  );
}
