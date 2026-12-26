"use client";

import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "@/lib/cn";
import { EmptyState } from "./primitives";

export interface DailyChartPoint {
  label: string;
  nprMinor: number;
  grossInrMinor: number;
  commissionInrMinor: number;
  paidInrMinor: number;
}

export interface MonthChartPoint {
  label: string;
  commissionInrMinor: number;
  expenseInrMinor: number;
  netMinor: number;
  nprMinor: number;
}

export interface YearChartPoint {
  year: string;
  commissionInrMinor: number;
  netMinor: number;
  expenseInrMinor: number;
}

const BRAND = "#047857";
const MINT = "#5ecfa4";
const AMBER = "#d97706";
const GRID = "#e8eee9";

function compact(value: number, currency: "INR" | "NPR"): string {
  const rupees = value / 100;
  const formatted = new Intl.NumberFormat("en-IN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(rupees);
  return currency === "INR" ? `₹${formatted}` : `NPR ${formatted}`;
}

interface TooltipShape {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ name?: string; value?: number; color?: string; dataKey?: string }>;
  currency?: "INR" | "NPR";
  currencies?: Record<string, "INR" | "NPR">;
  labels?: Record<string, string>;
}

function ChartTooltip({ active, payload, label, currency = "INR", currencies, labels }: TooltipShape) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2 shadow-lift">
      <p className="mb-1 text-[0.7rem] font-semibold uppercase tracking-wide text-ink-mute">{label}</p>
      {payload.map((item) => (
        <p key={item.dataKey} className="nums flex items-center gap-2 text-xs text-ink">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: item.color }} />
          <span className="text-ink-soft">{labels?.[item.dataKey ?? ""] ?? item.name}:</span>
          <span className="font-bold">
            {compact(Number(item.value ?? 0), currencies?.[item.dataKey ?? ""] ?? currency)}
          </span>
        </p>
      ))}
    </div>
  );
}

const axisProps = {
  tick: { fontSize: 10.5, fill: "#7c9086" },
  tickLine: false,
  axisLine: false,
} as const;

export function ChartCard({
  title,
  subtitle,
  action,
  height = 260,
  empty,
  emptyLabel,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  height?: number;
  empty?: boolean;
  emptyLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-2xl border border-line bg-white p-4 shadow-card sm:p-5", className)}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold tracking-tight text-ink">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-xs text-ink-mute">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      {empty ? (
        <EmptyState
          title={emptyLabel ?? "No completed exchanges yet"}
          description="Charts populate automatically as completed transactions are recorded."
          className="py-10"
        />
      ) : (
        <div style={{ height, width: "100%" }}>
          <ResponsiveContainer width="100%" height="100%">
            {children as React.ReactElement}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export function ProfitTrendChart({ data }: { data: DailyChartPoint[] }) {
  const empty = data.every((point) => point.commissionInrMinor === 0);
  return (
    <ChartCard
      title="Profit trend"
      subtitle="Commission earned per day in the selected range"
      empty={empty}
    >
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="profitFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={BRAND} stopOpacity={0.25} />
            <stop offset="100%" stopColor={BRAND} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 6" stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...axisProps} minTickGap={28} />
        <YAxis {...axisProps} width={54} tickFormatter={(value) => compact(Number(value), "INR")} />
        <Tooltip
          content={<ChartTooltip labels={{ commissionInrMinor: "Commission" }} />}
          cursor={{ stroke: "#c9d8cf", strokeDasharray: "4 4" }}
        />
        <Area
          type="monotone"
          dataKey="commissionInrMinor"
          name="Commission"
          stroke={BRAND}
          strokeWidth={2.2}
          fill="url(#profitFill)"
          dot={false}
          activeDot={{ r: 3.5, strokeWidth: 2, stroke: "#ffffff" }}
        />
      </AreaChart>
    </ChartCard>
  );
}

export function CommissionLineChart({ data }: { data: DailyChartPoint[] }) {
  const empty = data.every((point) => point.commissionInrMinor === 0);
  return (
    <ChartCard title="Commission earnings" subtitle="Daily commission flow" empty={empty}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 6" stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...axisProps} minTickGap={28} />
        <YAxis {...axisProps} width={54} tickFormatter={(value) => compact(Number(value), "INR")} />
        <Tooltip content={<ChartTooltip labels={{ commissionInrMinor: "Commission" }} />} />
        <Line
          type="monotone"
          dataKey="commissionInrMinor"
          name="Commission"
          stroke={MINT}
          strokeWidth={2.2}
          dot={false}
          activeDot={{ r: 3.5 }}
        />
      </LineChart>
    </ChartCard>
  );
}

export function NprVolumeChart({ data }: { data: DailyChartPoint[] }) {
  const empty = data.every((point) => point.nprMinor === 0);
  return (
    <ChartCard title="NPR exchange volume" subtitle="NPR received per day" empty={empty}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 6" stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...axisProps} minTickGap={28} />
        <YAxis {...axisProps} width={58} tickFormatter={(value) => compact(Number(value), "NPR")} />
        <Tooltip content={<ChartTooltip currency="NPR" labels={{ nprMinor: "NPR received" }} />} />
        <Bar dataKey="nprMinor" name="NPR received" fill={BRAND} radius={[4, 4, 0, 0]} maxBarSize={26} />
      </BarChart>
    </ChartCard>
  );
}

export function MonthlyProfitChart({ data }: { data: MonthChartPoint[] }) {
  const empty = data.every((point) => point.commissionInrMinor === 0 && point.expenseInrMinor === 0);
  return (
    <ChartCard
      title="Monthly profit"
      subtitle="Commission, expenses and net profit by month"
      empty={empty}
      height={280}
    >
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
        <CartesianGrid strokeDasharray="3 6" stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} width={54} tickFormatter={(value) => compact(Number(value), "INR")} />
        <Tooltip
          content={
            <ChartTooltip
              labels={{ commissionInrMinor: "Commission", expenseInrMinor: "Expenses", netMinor: "Net profit" }}
            />
          }
        />
        <Bar dataKey="commissionInrMinor" name="Commission" fill={MINT} radius={[4, 4, 0, 0]} maxBarSize={14} />
        <Bar dataKey="expenseInrMinor" name="Expenses" fill={AMBER} radius={[4, 4, 0, 0]} maxBarSize={14} />
        <Bar dataKey="netMinor" name="Net profit" fill={BRAND} radius={[4, 4, 0, 0]} maxBarSize={14} />
      </BarChart>
    </ChartCard>
  );
}

export function YearlyProfitChart({ data }: { data: YearChartPoint[] }) {
  const empty = data.every((point) => point.netMinor === 0 && point.commissionInrMinor === 0);
  return (
    <ChartCard title="Yearly profit" subtitle="Net business profit by year" empty={empty}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 6" stroke={GRID} vertical={false} />
        <XAxis dataKey="year" {...axisProps} />
        <YAxis {...axisProps} width={54} tickFormatter={(value) => compact(Number(value), "INR")} />
        <Tooltip
          content={<ChartTooltip labels={{ netMinor: "Net profit", commissionInrMinor: "Commission" }} />}
        />
        <Bar dataKey="commissionInrMinor" name="Commission" fill={MINT} radius={[5, 5, 0, 0]} maxBarSize={30} />
        <Bar dataKey="netMinor" name="Net profit" fill={BRAND} radius={[5, 5, 0, 0]} maxBarSize={30} />
      </BarChart>
    </ChartCard>
  );
}

export interface CurrencyFlowChartPoint {
  pair: string;
  count: number;
  paidMinor: number;
}

export function CurrencyFlowChart({ data }: { data: CurrencyFlowChartPoint[] }) {
  const rows = data.slice(0, 8);
  const empty = rows.every((point) => point.paidMinor === 0);
  return (
    <ChartCard
      title="Currency-wise exchange flow"
      subtitle="Paid-out value and count by currency pair in the selected range"
      empty={empty}
      height={280}
    >
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 6" stroke={GRID} horizontal={false} />
        <XAxis type="number" {...axisProps} tickFormatter={(value) => compact(Number(value), "INR")} />
        <YAxis type="category" dataKey="pair" width={78} {...axisProps} />
        <Tooltip
          content={
            <ChartTooltip
              labels={{ paidMinor: "Paid out", count: "Exchanges" }}
              currencies={{ paidMinor: "INR", count: "INR" }}
            />
          }
          cursor={{ fill: "rgba(4, 120, 87, 0.05)" }}
        />
        <Bar dataKey="paidMinor" name="Paid out" fill={BRAND} radius={[0, 5, 5, 0]} maxBarSize={22} />
      </BarChart>
    </ChartCard>
  );
}

export interface CashBalanceChartPoint {
  label: string;
  nprMinor: number;
  inrMinor: number;
}

export function CashBalanceChart({ data }: { data: CashBalanceChartPoint[] }) {
  const empty = data.every((point) => point.nprMinor === 0 && point.inrMinor === 0);
  return (
    <ChartCard
      title="Cash balance movement"
      subtitle="Closing NPR and INR cash balance per day in the selected range"
      empty={empty}
      height={280}
    >
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 6" stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...axisProps} minTickGap={28} />
        <YAxis {...axisProps} width={58} tickFormatter={(value) => compact(Number(value), "NPR")} />
        <Tooltip
          content={
            <ChartTooltip
              labels={{ nprMinor: "NPR cash", inrMinor: "INR cash" }}
              currencies={{ nprMinor: "NPR", inrMinor: "INR" }}
            />
          }
        />
        <Line
          type="monotone"
          dataKey="nprMinor"
          name="NPR cash"
          stroke={BRAND}
          strokeWidth={2.2}
          dot={false}
          activeDot={{ r: 3.5 }}
        />
        <Line
          type="monotone"
          dataKey="inrMinor"
          name="INR cash"
          stroke={AMBER}
          strokeWidth={2.2}
          dot={false}
          activeDot={{ r: 3.5 }}
        />
      </LineChart>
    </ChartCard>
  );
}
