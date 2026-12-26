import Link from "next/link";
import type { Metadata } from "next";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Clock3,
  FileBarChart,
  ReceiptText,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  PageHeader,
  SectionHeading,
  StatCard,
} from "@/components/ui/primitives";
import { AmendClosingButton, CloseDayForm } from "@/components/closing/closing-forms";
import { requireUserWithSettings } from "@/lib/services/auth";
import {
  computeDaySnapshot,
  getDailyClosing,
  listDailyClosings,
} from "@/lib/services/closing";
import { addDaysToKey, isValidDateKey, todayKey } from "@/lib/dates";
import { formatCurrency, formatDateTime, formatDayKey, formatTime } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Daily closing" };

export default async function ClosingPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { user, settings } = await requireUserWithSettings();
  const params = await searchParams;
  const today = todayKey();
  const date = params.date && isValidDateKey(params.date) ? params.date : today;
  const precision = settings.currency_precision;

  const [snapshot, existing, closings] = await Promise.all([
    computeDaySnapshot(user.id, date),
    getDailyClosing(user.id, date),
    listDailyClosings(user.id, 45),
  ]);

  const nprLine = snapshot.cash.find((line) => line.currency === "NPR");
  const inrLine = snapshot.cash.find((line) => line.currency === "INR");
  const expectedNpr = existing ? existing.expected_npr_minor : nprLine?.expectedClosingMinor ?? 0;
  const expectedInr = existing ? existing.expected_inr_minor : inrLine?.expectedClosingMinor ?? 0;
  const requireActual = settings.closing_require_actual !== 0;
  const prevDate = addDaysToKey(date, -1);
  const nextDate = addDaysToKey(date, 1);
  const isTodayOrFuture = date >= today;
  const reportQuery = `type=daily-closing&range=custom&from=${date}&to=${date}`;
  const cashReportQuery = `type=cash-reconciliation&range=custom&from=${date}&to=${date}`;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Daily closing"
        title="Close business day"
        description="Review the day's exchanges, expenses and cash position, count the physical cash and close the day. Closed days keep a permanent snapshot."
        actions={
          <>
            <Link href={`/reports?${reportQuery}`}>
              <Button variant="outline" size="sm">
                <FileBarChart size={14} /> Closing report
              </Button>
            </Link>
            <Link href={`/reports?${cashReportQuery}`}>
              <Button variant="outline" size="sm">
                Cash reconciliation
              </Button>
            </Link>
          </>
        }
      />

      <Card className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-ink-mute">Business day</span>
          <span className="nums rounded-full bg-brand-mist px-3 py-1 text-xs font-bold text-brand-dark">
            {formatDayKey(date)}
          </span>
          {date === today ? <Badge tone="brand">Today</Badge> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/closing?date=${prevDate}`}>
            <Button variant="outline" size="sm">
              <ArrowLeft size={14} /> Previous day
            </Button>
          </Link>
          {!isTodayOrFuture ? (
            <Link href={`/closing?date=${nextDate}`}>
              <Button variant="outline" size="sm">
                Next day <ArrowRight size={14} />
              </Button>
            </Link>
          ) : null}
          <form method="get" action="/closing" className="flex items-center gap-1.5">
            <input
              type="date"
              name="date"
              defaultValue={date}
              max={today}
              aria-label="Choose closing date"
              className="input-base h-8.5 w-auto px-2.5 text-xs"
            />
            <Button type="submit" variant="dark" size="sm">
              View
            </Button>
          </form>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Completed exchanges"
          value={String(snapshot.totals.count)}
          hint={`${snapshot.statusCounts.pending} pending · ${snapshot.statusCounts.partially_paid} partial`}
        />
        <StatCard
          label="NPR received"
          value={formatCurrency(snapshot.totals.nprMinor, "NPR", precision)}
          hint="Completed exchanges today"
        />
        <StatCard
          label="Gross INR"
          value={formatCurrency(snapshot.totals.grossInrMinor, "INR", precision)}
          hint={`Commission ${formatCurrency(snapshot.totals.commissionInrMinor, "INR", precision)}`}
        />
        <StatCard
          label="INR paid out"
          value={formatCurrency(snapshot.totals.paidInrMinor, "INR", precision)}
          hint="Net of actual paid amounts"
        />
        <StatCard
          label="Expenses"
          value={formatCurrency(snapshot.expenseInrMinor, "INR", precision)}
          hint={`${snapshot.expensesByCategory.length} categor${snapshot.expensesByCategory.length === 1 ? "y" : "ies"}`}
        />
        <StatCard
          label="Net profit"
          value={formatCurrency(snapshot.netProfitInrMinor, "INR", precision)}
          hint="Commission − expenses"
          variant={snapshot.netProfitInrMinor >= 0 ? "brand" : "amber"}
        />
        <StatCard
          label="Pending exchanges"
          value={String(snapshot.pending.count)}
          hint={`${formatCurrency(snapshot.pending.payableInrMinor, "INR", precision)} payable`}
          variant={snapshot.pending.count > 0 ? "amber" : "light"}
        />
        <StatCard
          label="Day status"
          value={
            existing ? (
              <span className="flex items-center gap-2 text-base">
                <CheckCircle2 size={17} className="text-emerald-500" />
                {existing.status === "amended" ? "Amended" : "Closed"}
              </span>
            ) : (
              <span className="flex items-center gap-2 text-base text-amber-700">
                <Clock3 size={17} /> Open
              </span>
            )
          }
          hint={existing ? `Closed ${formatDateTime(existing.closed_at)}` : "Not closed yet"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <SectionHeading
            title={existing ? `${formatDayKey(date)} is closed` : `Close ${formatDayKey(date)}`}
            subtitle={
              existing
                ? "Physical cash recorded for this day. Snapshots never change when later data is edited."
                : "Enter the physical cash counted in the drawer for NPR and INR, then close the day."
            }
            action={existing ? <Badge tone={existing.status === "amended" ? "amber" : "brand"}>{existing.status === "amended" ? "Amended" : "Closed"}</Badge> : <Badge tone="amber">Open</Badge>}
          />

          {existing ? (
            <div className="mt-4 space-y-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-line bg-[#f8faf8] px-3.5 py-3">
                  <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">NPR counted</p>
                  <p className="nums mt-1 text-sm font-bold text-ink">
                    {formatCurrency(existing.actual_npr_minor, "NPR", precision)}
                  </p>
                  <p className="nums mt-0.5 text-[0.7rem] text-ink-mute">
                    Expected {formatCurrency(existing.expected_npr_minor, "NPR", precision)} ·{" "}
                    <span className={existing.difference_npr_minor === 0 ? "font-bold text-emerald-700" : "font-bold text-rose-600"}>
                      {existing.difference_npr_minor === 0
                        ? "matched"
                        : `${existing.difference_npr_minor > 0 ? "+" : "−"}${formatCurrency(Math.abs(existing.difference_npr_minor), "NPR", precision)}`}
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-[#f8faf8] px-3.5 py-3">
                  <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-mute">INR counted</p>
                  <p className="nums mt-1 text-sm font-bold text-ink">
                    {formatCurrency(existing.actual_inr_minor, "INR", precision)}
                  </p>
                  <p className="nums mt-0.5 text-[0.7rem] text-ink-mute">
                    Expected {formatCurrency(existing.expected_inr_minor, "INR", precision)} ·{" "}
                    <span className={existing.difference_inr_minor === 0 ? "font-bold text-emerald-700" : "font-bold text-rose-600"}>
                      {existing.difference_inr_minor === 0
                        ? "matched"
                        : `${existing.difference_inr_minor > 0 ? "+" : "−"}${formatCurrency(Math.abs(existing.difference_inr_minor), "INR", precision)}`}
                    </span>
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-line px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
                <p>
                  <span className="font-bold text-ink">Closed by:</span> {existing.closed_by_name || existing.closed_by} ·{" "}
                  {formatDateTime(existing.closed_at)}
                </p>
                {existing.notes ? (
                  <p className="mt-1">
                    <span className="font-bold text-ink">Notes:</span> {existing.notes}
                  </p>
                ) : null}
                {existing.status === "amended" ? (
                  <p className="mt-1 text-amber-800">
                    <span className="font-bold">Amended:</span> {existing.amended_by_name || "—"} ·{" "}
                    {existing.amended_at ? formatDateTime(existing.amended_at) : "—"} — {existing.amend_reason}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[0.7rem] text-ink-mute">
                  Need to correct the counted cash? Amend with a reason — the original is preserved in audit history.
                </p>
                <AmendClosingButton
                  closingId={existing.id}
                  closeDate={existing.close_date}
                  expectedNprMinor={existing.expected_npr_minor}
                  expectedInrMinor={existing.expected_inr_minor}
                  actualNprMinor={existing.actual_npr_minor}
                  actualInrMinor={existing.actual_inr_minor}
                  notes={existing.notes}
                  precision={precision}
                />
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <CloseDayForm
                closeDate={date}
                expectedNprMinor={expectedNpr}
                expectedInrMinor={expectedInr}
                requireActual={requireActual}
                precision={precision}
              />
            </div>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <SectionHeading
            title="Cash reconciliation"
            subtitle="Opening → expected closing for every currency with activity"
            action={<CalendarCheck size={16} className="text-ink-mute" />}
          />
          {snapshot.cash.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-ink-mute">
              No cash balances or movements for this day.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Currency</th>
                    <th className="cell-right">Opening</th>
                    <th className="cell-right">In</th>
                    <th className="cell-right">Out</th>
                    <th className="cell-right">Expected closing</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.cash.map((line) => (
                    <tr key={line.currency}>
                      <td className="text-xs font-bold text-ink">{line.currency}</td>
                      <td className="cell-right nums text-xs">{formatCurrency(line.openingMinor, line.currency, precision)}</td>
                      <td className="cell-right nums text-xs text-emerald-700">
                        +{formatCurrency(line.transactionIn + line.manualIn, line.currency, precision)}
                      </td>
                      <td className="cell-right nums text-xs text-rose-600">
                        −{formatCurrency(line.transactionOut + line.manualOut, line.currency, precision)}
                      </td>
                      <td className="cell-right nums text-xs font-bold text-ink">
                        {formatCurrency(line.expectedClosingMinor, line.currency, precision)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-brand-mist/60 px-3 py-2 text-[0.7rem] leading-relaxed text-brand-dark">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
            Depending on the business model, customer payouts and receipts are recorded as cash movements when an
            exchange is marked completed.
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <SectionHeading
            title="Pending items"
            subtitle="Pending and partially paid exchanges across all days"
            action={<ReceiptText size={16} className="text-ink-mute" />}
          />
          {snapshot.pending.items.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-ink-mute">
              No pending exchanges. Everything is settled.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line-soft">
              {snapshot.pending.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <Link
                      href={`/transactions/${item.id}`}
                      className="nums text-xs font-bold text-ink hover:text-brand-dark"
                    >
                      {item.id}
                    </Link>
                    <p className="truncate text-[0.7rem] text-ink-mute">
                      {item.pair} · {item.customerName || "Walk-in"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="nums text-xs font-bold text-ink">
                      {formatCurrency(item.payableMinor, "INR", precision)}
                    </p>
                    <Badge tone={item.status === "pending" ? "amber" : "sky"}>
                      {item.status === "pending" ? "Pending" : "Partially paid"}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <SectionHeading title="Expenses by category" subtitle={`Recorded on ${formatDayKey(date)}`} />
          {snapshot.expensesByCategory.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-ink-mute">
              No expenses recorded for this day.
            </p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {snapshot.expensesByCategory.map((row) => (
                <li
                  key={row.category}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2"
                >
                  <span className="text-xs font-semibold text-ink">
                    {row.category} <span className="font-normal text-ink-mute">× {row.count}</span>
                  </span>
                  <span className="nums text-xs font-bold text-ink">
                    {formatCurrency(row.inrEquivalentMinor, "INR", precision)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="px-4 pt-4 sm:px-5">
          <SectionHeading
            title="Closing history"
            subtitle="Most recent closed and amended business days"
          />
        </div>
        {closings.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-ink-mute">No business day has been closed yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Status</th>
                  <th className="cell-right">Exchanges</th>
                  <th className="cell-right">NPR expected</th>
                  <th className="cell-right">NPR counted</th>
                  <th className="cell-right">NPR diff</th>
                  <th className="cell-right">INR expected</th>
                  <th className="cell-right">INR counted</th>
                  <th className="cell-right">INR diff</th>
                  <th>Closed by</th>
                  <th className="cell-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {closings.map((row) => {
                  const diffNpr = row.difference_npr_minor;
                  const diffInr = row.difference_inr_minor;
                  return (
                    <tr key={row.id} className={cn(row.close_date === date && "bg-brand-mist/30")}>
                      <td className="cell-nowrap">
                        <Link
                          href={`/closing?date=${row.close_date}`}
                          className="nums text-xs font-bold text-ink hover:text-brand-dark"
                        >
                          {row.close_date}
                        </Link>
                      </td>
                      <td>
                        <Badge tone={row.status === "amended" ? "amber" : "brand"}>
                          {row.status === "amended" ? "Amended" : "Closed"}
                        </Badge>
                      </td>
                      <td className="cell-right nums text-xs">{row.parsed.totals?.count ?? 0}</td>
                      <td className="cell-right nums text-xs">{formatCurrency(row.expected_npr_minor, "NPR", precision)}</td>
                      <td className="cell-right nums text-xs">{formatCurrency(row.actual_npr_minor, "NPR", precision)}</td>
                      <td className={cn("cell-right nums text-xs font-semibold", diffNpr === 0 ? "text-emerald-700" : "text-rose-600")}>
                        {formatCurrency(diffNpr, "NPR", precision)}
                      </td>
                      <td className="cell-right nums text-xs">{formatCurrency(row.expected_inr_minor, "INR", precision)}</td>
                      <td className="cell-right nums text-xs">{formatCurrency(row.actual_inr_minor, "INR", precision)}</td>
                      <td className={cn("cell-right nums text-xs font-semibold", diffInr === 0 ? "text-emerald-700" : "text-rose-600")}>
                        {formatCurrency(diffInr, "INR", precision)}
                      </td>
                      <td className="cell-nowrap text-xs text-ink-soft">
                        <span className="block">{row.closed_by_name || "—"}</span>
                        <span className="block text-[0.65rem] text-ink-mute">{formatTime(row.closed_at)}</span>
                      </td>
                      <td className="cell-right">
                        <Link href={`/closing?date=${row.close_date}`}>
                          <Button size="sm" variant="ghost">
                            View
                          </Button>
                        </Link>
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
