"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, History, RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, Button, Card, EmptyState, Field, PageHeader, SectionHeading, Select, Input } from "@/components/ui/primitives";
import { ChartCard } from "@/components/ui/charts";
import { currencyFlag } from "@/lib/currencies";
import { formatDateTime } from "@/lib/format";
import { formatPairRate } from "@/lib/rates";
import type { RateHistoryResult } from "@/lib/services/rates";

export interface HistoryFilterState {
  from: string;
  to: string;
  currency: string;
  dateFrom: string;
  dateTo: string;
}

interface HistoryPoint {
  label: string;
  custom: number | null;
  market: number | null;
}

const BRAND = "#047857";
const AMBER = "#d97706";
const GRID = "#e8eee9";
const axisProps = {
  tick: { fontSize: 10.5, fill: "#7c9086" },
  tickLine: false,
  axisLine: false,
} as const;

interface TooltipShape {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ name?: string; value?: number; color?: string; dataKey?: string }>;
}

function RateTooltip({ active, payload, label }: TooltipShape) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2 shadow-lift">
      <p className="mb-1 text-[0.7rem] font-semibold uppercase tracking-wide text-ink-mute">{label}</p>
      {payload.map((item) => (
        <p key={item.dataKey} className="nums flex items-center gap-2 text-xs text-ink">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: item.color }} />
          <span className="text-ink-soft">
            {item.dataKey === "custom" ? "Custom business rate" : "Market reference rate"}:
          </span>
          <span className="font-bold">{formatPairRate(String(item.value ?? ""))}</span>
        </p>
      ))}
    </div>
  );
}

export function RateHistoryView({
  data,
  filters,
}: {
  data: RateHistoryResult;
  filters: HistoryFilterState;
}) {
  const router = useRouter();
  const pairValue = filters.from && filters.to ? `${filters.from}|${filters.to}` : "";
  const [selectedPair, setSelectedPair] = useState(pairValue);
  const [currency, setCurrency] = useState(pairValue ? "" : filters.currency);
  const [dateFrom, setDateFrom] = useState(filters.dateFrom);
  const [dateTo, setDateTo] = useState(filters.dateTo);

  useEffect(() => {
    setSelectedPair(pairValue);
    setCurrency(pairValue ? "" : filters.currency);
    setDateFrom(filters.dateFrom);
    setDateTo(filters.dateTo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.from, filters.to, filters.currency, filters.dateFrom, filters.dateTo]);

  const navigate = (next: {
    pair?: string;
    currency?: string;
    dateFrom?: string;
    dateTo?: string;
  }) => {
    const params = new URLSearchParams();
    if (next.pair) {
      const [f, t] = next.pair.split("|");
      if (f && t) {
        params.set("from", f);
        params.set("to", t);
      }
    } else if (next.currency) {
      params.set("currency", next.currency);
    }
    if (next.dateFrom) params.set("dateFrom", next.dateFrom);
    if (next.dateTo) params.set("dateTo", next.dateTo);
    const qs = params.toString();
    router.push(`/rates/history${qs ? `?${qs}` : ""}`);
  };

  const pairLabel = (from: string, to: string) => `${currencyFlag(from)} ${from} → ${currencyFlag(to)} ${to}`;

  const rowsAsc = useMemo(() => [...data.rows].reverse(), [data.rows]);
  const chartData: HistoryPoint[] = useMemo(
    () =>
      rowsAsc.map((row) => ({
        label: formatDateTime(row.created_at).replace(/\s?\d{4},?/, "").replace(/,\s*/, " "),
        custom: row.custom_rate !== null && row.custom_rate !== undefined ? Number(row.custom_rate) : null,
        market: row.market_rate !== null && row.market_rate !== undefined ? Number(row.market_rate) : null,
      })),
    [rowsAsc]
  );
  const singlePair = useMemo(() => {
    const keys = new Set(rowsAsc.map((row) => `${row.from_currency}|${row.to_currency}`));
    return keys.size === 1 ? Array.from(keys)[0] : null;
  }, [rowsAsc]);

  const setCount = data.rows.filter((row) => row.action === "custom_rate_set").length;
  const resetCount = data.rows.filter((row) => row.action === "custom_rate_reset").length;
  const hasActiveFilters = Boolean(pairValue || filters.currency || filters.dateFrom || filters.dateTo);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Exchange rate history"
        title="Rate history"
        description="Every custom business rate change and reset to market, with previous rate, new rate, market rate at the time and who changed it."
        backHref="/rates"
        actions={
          <Link href="/rates">
            <Button variant="outline">
              <SlidersHorizontal size={15} /> Global rates
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-3.5">
          <p className="text-[0.68rem] font-semibold uppercase tracking-wide text-ink-mute">Changes shown</p>
          <p className="nums mt-1 text-xl font-extrabold text-ink">{data.rows.length}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[0.68rem] font-semibold uppercase tracking-wide text-ink-mute">Custom rates set</p>
          <p className="nums mt-1 text-xl font-extrabold text-brand-dark">{setCount}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[0.68rem] font-semibold uppercase tracking-wide text-ink-mute">Resets to market</p>
          <p className="nums mt-1 text-xl font-extrabold text-amber-700">{resetCount}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[0.68rem] font-semibold uppercase tracking-wide text-ink-mute">Last change</p>
          <p className="nums mt-1 text-sm font-bold text-ink">
            {data.rows[0] ? formatDateTime(data.rows[0].created_at) : "—"}
          </p>
        </Card>
      </div>

      <Card className="space-y-4 p-4 sm:p-5">
        <SectionHeading
          title="Filters"
          subtitle="Filter by currency pair, currency, or date range"
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={() => navigate({})}
                className="text-xs font-bold text-brand-dark hover:underline"
              >
                Clear filters
              </button>
            ) : null
          }
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Currency pair" htmlFor="filterPair">
            <Select
              id="filterPair"
              value={selectedPair}
              onChange={(event) => {
                const value = event.target.value;
                setSelectedPair(value);
                if (value) setCurrency("");
                navigate({
                  pair: value,
                  currency: value ? "" : currency,
                  dateFrom,
                  dateTo,
                });
              }}
            >
              <option value="">All pairs</option>
              {data.pairs.map((pair) => (
                <option key={`${pair.from}|${pair.to}`} value={`${pair.from}|${pair.to}`}>
                  {pair.from} → {pair.to}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Currency (either side)" htmlFor="filterCurrency">
            <Select
              id="filterCurrency"
              value={currency}
              disabled={Boolean(selectedPair)}
              onChange={(event) => {
                const value = event.target.value;
                setCurrency(value);
                if (value) setSelectedPair("");
                navigate({ currency: value, pair: value ? "" : selectedPair, dateFrom, dateTo });
              }}
            >
              <option value="">All currencies</option>
              {data.currencies.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.flag} {entry.code} — {entry.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From date" htmlFor="filterDateFrom">
            <Input
              id="filterDateFrom"
              type="date"
              value={dateFrom}
              onChange={(event) => {
                const value = event.target.value;
                setDateFrom(value);
                navigate({ pair: selectedPair, currency: selectedPair ? "" : currency, dateFrom: value, dateTo });
              }}
            />
          </Field>
          <Field label="To date" htmlFor="filterDateTo">
            <Input
              id="filterDateTo"
              type="date"
              value={dateTo}
              onChange={(event) => {
                const value = event.target.value;
                setDateTo(value);
                navigate({ pair: selectedPair, currency: selectedPair ? "" : currency, dateFrom, dateTo: value });
              }}
            />
          </Field>
        </div>
      </Card>

      <ChartCard
        title={singlePair ? `Rate movement · ${singlePair.replace("|", " → ")}` : "Rate movement"}
        subtitle={
          singlePair
            ? "Custom business rate against the market reference rate at each change"
            : "Select a currency pair above to see its rate movement over time"
        }
        empty={chartData.length === 0 || !singlePair}
        emptyLabel={
          chartData.length === 0 ? "No rate changes match your filters" : "Choose one pair to chart its history"
        }
        height={250}
      >
        <LineChart data={chartData} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 6" stroke={GRID} vertical={false} />
          <XAxis dataKey="label" {...axisProps} minTickGap={28} />
          <YAxis
            {...axisProps}
            width={66}
            domain={["auto", "auto"]}
            tickFormatter={(value) => formatPairRate(String(value))}
          />
          <Tooltip content={<RateTooltip />} cursor={{ stroke: "#c9d8cf", strokeDasharray: "4 4" }} />
          <Line
            type="monotone"
            dataKey="market"
            name="Market"
            stroke={AMBER}
            strokeWidth={2}
            strokeDasharray="5 4"
            dot={{ r: 2.5, strokeWidth: 0, fill: AMBER }}
            activeDot={{ r: 4 }}
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="custom"
            name="Custom"
            stroke={BRAND}
            strokeWidth={2.4}
            dot={{ r: 3, strokeWidth: 0, fill: BRAND }}
            activeDot={{ r: 4.5, strokeWidth: 2, stroke: "#ffffff" }}
            connectNulls
          />
        </LineChart>
      </ChartCard>

      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-4 sm:px-5">
          <SectionHeading
            title="Rate change log"
            subtitle="Newest changes first · historical transactions are never altered by rate edits"
          />
        </div>
        {data.rows.length === 0 ? (
          <EmptyState
            icon={<History size={19} />}
            title={hasActiveFilters ? "No rate changes match your filters" : "No rate changes yet"}
            description={
              hasActiveFilters
                ? "Try a different pair, currency or date range."
                : "Save or reset a custom business rate on the Global Exchange Rates page and every change will be recorded here."
            }
            action={
              hasActiveFilters ? (
                <Button size="sm" variant="outline" onClick={() => navigate({})}>
                  Clear filters
                </Button>
              ) : (
                <Link href="/rates">
                  <Button size="sm">
                    Open Global Exchange Rates <ArrowRight size={14} />
                  </Button>
                </Link>
              )
            }
          />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date &amp; time</th>
                  <th>Pair</th>
                  <th>Action</th>
                  <th className="cell-right">Previous rate</th>
                  <th className="cell-right">New rate</th>
                  <th className="cell-right hidden md:table-cell">Market rate</th>
                  <th className="cell-right hidden lg:table-cell">Custom rate</th>
                  <th className="hidden sm:table-cell">Changed by</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="cell-nowrap text-xs text-ink-soft">{formatDateTime(row.created_at)}</td>
                    <td className="cell-nowrap text-xs font-bold text-ink">
                      {pairLabel(row.from_currency, row.to_currency)}
                    </td>
                    <td>
                      {row.action === "custom_rate_reset" ? (
                        <Badge tone="amber" className="gap-1 whitespace-nowrap">
                          <RotateCcw size={11} /> Reset to market
                        </Badge>
                      ) : (
                        <Badge tone="brand" className="whitespace-nowrap">
                          Custom rate set
                        </Badge>
                      )}
                    </td>
                    <td className="cell-right nums text-xs text-ink-soft">
                      {row.previous_rate ? formatPairRate(row.previous_rate) : "—"}
                    </td>
                    <td className="cell-right nums text-xs font-bold text-ink">
                      {formatPairRate(row.new_rate)}
                    </td>
                    <td className="cell-right nums hidden text-xs text-ink-soft md:table-cell">
                      {row.market_rate ? formatPairRate(row.market_rate) : "—"}
                    </td>
                    <td className="cell-right nums hidden text-xs lg:table-cell">
                      {row.custom_rate ? (
                        <span className="font-bold text-brand-dark">{formatPairRate(row.custom_rate)}</span>
                      ) : (
                        <span className="text-ink-mute">Market</span>
                      )}
                    </td>
                    <td className="cell-nowrap hidden text-xs text-ink-soft sm:table-cell">
                      {row.changed_by_name || row.changed_by}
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
