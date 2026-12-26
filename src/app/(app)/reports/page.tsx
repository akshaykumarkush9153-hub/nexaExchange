import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { FileBarChart, Info } from "lucide-react";
import { Card, EmptyState, PageHeader, SectionHeading } from "@/components/ui/primitives";
import { DateFilter } from "@/components/ui/date-filter";
import { ExportButtons } from "@/components/ui/export-buttons";
import { requireUserWithSettings } from "@/lib/services/auth";
import { buildReport, REPORT_OPTIONS, type ReportType } from "@/lib/services/reports";
import { presetRange } from "@/lib/dates";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Reports" };

type SearchParams = { type?: string; range?: string; from?: string; to?: string };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user } = await requireUserWithSettings();
  const params = await searchParams;
  const type = (REPORT_OPTIONS.some((option) => option.value === params.type)
    ? params.type
    : "monthly") as ReportType;
  const range = presetRange(params.range ?? "this-month", params.from, params.to);
  const report = await buildReport(user.id, type, range.fromKey, range.toKey);

  const rangeQuery = new URLSearchParams({ range: range.preset });
  if (range.preset === "custom") {
    rangeQuery.set("from", range.fromKey);
    rangeQuery.set("to", range.toKey);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Reports"
        title="Business reports"
        description="Ready-made reports covering daily closing, cash reconciliation, currency-wise flow, profit & loss, transactions, customers, commission and expenses. Export any report to PDF, Excel or CSV."
        actions={
          <ExportButtons
            title={report.title}
            subtitle={report.subtitle}
            tables={report.tables}
            fileBase={report.fileBase}
          />
        }
      />

      <Suspense fallback={<div className="h-9 animate-pulse rounded-xl bg-[#e6ece7]" />}>
        <DateFilter preset={range.preset} fromKey={range.fromKey} toKey={range.toKey} basePath="/reports" />
      </Suspense>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
        <Card className="h-fit p-2">
          <nav aria-label="Report types" className="flex gap-1 overflow-x-auto lg:flex-col">
            {REPORT_OPTIONS.map((option) => {
              const query = new URLSearchParams(rangeQuery);
              query.set("type", option.value);
              const active = option.value === type;
              return (
                <Link
                  key={option.value}
                  href={`/reports?${query.toString()}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition",
                    active
                      ? "bg-brand-mist text-brand-dark"
                      : "text-ink-soft hover:bg-[#f4f7f5] hover:text-ink"
                  )}
                >
                  {option.label}
                </Link>
              );
            })}
          </nav>
        </Card>

        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="border-b border-line px-4 py-4 sm:px-5">
              <SectionHeading title={report.title} subtitle={report.subtitle} />
            </div>

            {report.tables.every((table) => table.rows.length === 0) ? (
              <EmptyState
                icon={<FileBarChart size={19} />}
                title="No data for this report"
                description="Nothing was recorded in the selected range. Try a different period or start recording exchanges."
              />
            ) : (
              report.tables.map((table, tableIndex) => (
                <div key={`${table.title ?? "table"}-${tableIndex}`} className="overflow-x-auto border-b border-line last:border-b-0">
                  {table.title ? (
                    <p className="px-4 pt-4 text-xs font-bold uppercase tracking-[0.1em] text-ink-mute sm:px-5">
                      {table.title}
                    </p>
                  ) : null}
                  <table className="data-table mt-2">
                    <thead>
                      <tr>
                        {table.columns.map((column) => (
                          <th
                            key={column.key}
                            className={cn(column.align === "right" && "cell-right")}
                          >
                            {column.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {table.rows.map((row, rowIndex) => {
                        const isTotal = String(row[table.columns[0].key]).toLowerCase() === "total";
                        return (
                          <tr key={rowIndex} className={cn(isTotal && "bg-brand-mist/40 font-semibold")}>
                            {table.columns.map((column) => (
                              <td
                                key={column.key}
                                className={cn(
                                  "text-xs text-ink-soft",
                                  column.align === "right" && "cell-right nums"
                                )}
                              >
                                {String(row[column.key] ?? "—") || "—"}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))
            )}
          </Card>

          <Card className="flex gap-3 p-4">
            <Info size={16} className="mt-0.5 shrink-0 text-brand" />
            <div className="space-y-1 text-xs leading-relaxed text-ink-soft">
              {report.notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
