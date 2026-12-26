import { APP_TIMEZONE, type Currency } from "./constants";
import { formatMinorValue } from "./money";

export function formatMoney(minor: number, currency: Currency = "INR", precision = 2): string {
  return formatMinorValue(minor, currency, precision);
}

export function formatInr(minor: number, precision = 2): string {
  return formatMinorValue(minor, "INR", precision);
}

export function formatNpr(minor: number, precision = 2): string {
  return formatMinorValue(minor, "NPR", precision);
}

export function formatCurrency(minor: number, currency: string, precision = 2): string {
  return formatMinorValue(minor, currency, precision);
}

export function formatNumber(value: number, decimals = 0): string {
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatPercent(value: string | number, maxDecimals = 3): string {
  const num = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(num)) return "0%";
  return `${num.toLocaleString("en-IN", { maximumFractionDigits: maxDecimals })}%`;
}

export function formatRate(rate: string): string {
  const num = Number(rate);
  if (!Number.isFinite(num)) return rate;
  return num.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatMonthYear(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

export function formatDayKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
