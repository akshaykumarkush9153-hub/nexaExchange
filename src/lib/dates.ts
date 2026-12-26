import { APP_TIMEZONE } from "./constants";

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const offsetFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIMEZONE,
  hour12: false,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Milliseconds between the wall clock in APP_TIMEZONE and UTC at the given instant. */
function timeZoneOffsetMs(date: Date): number {
  const parts = offsetFormatter.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  let hour = get("hour");
  if (hour === 24) hour = 0;
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), hour, get("minute"), get("second"));
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return asUtc - truncated;
}

export function dateKeyOf(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return dateKeyFormatter.format(date);
}

export function monthKeyOf(value: Date | string): string {
  return dateKeyOf(value).slice(0, 7);
}

export function yearOf(value: Date | string): number {
  return Number(dateKeyOf(value).slice(0, 4));
}

export function todayKey(now: Date = new Date()): string {
  return dateKeyOf(now);
}

export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d) + days * 86_400_000);
  return next.toISOString().slice(0, 10);
}

/** UTC ISO instant for local midnight starting the given YYYY-MM-DD key. */
export function keyToUtcStart(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let instant = guess - timeZoneOffsetMs(new Date(guess));
  instant = guess - timeZoneOffsetMs(new Date(instant));
  return new Date(instant).toISOString();
}

export function keyToUtcEndExclusive(key: string): string {
  return keyToUtcStart(addDaysToKey(key, 1));
}

export function isValidDateKey(key: string | undefined | null): key is string {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export type RangePreset =
  | "today"
  | "yesterday"
  | "last7"
  | "last30"
  | "this-month"
  | "last-month"
  | "this-year"
  | "custom";

export interface DateRange {
  preset: RangePreset;
  fromKey: string;
  toKey: string;
  fromIso: string;
  toIso: string;
  label: string;
}

export function formatKeyLabel(key: string, withYear = false): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function makeRange(preset: RangePreset, fromKey: string, toKey: string, label: string): DateRange {
  return {
    preset,
    fromKey,
    toKey,
    fromIso: keyToUtcStart(fromKey),
    toIso: keyToUtcEndExclusive(toKey),
    label,
  };
}

export function presetRange(
  preset: string | undefined,
  fromKeyParam?: string,
  toKeyParam?: string,
  now: Date = new Date()
): DateRange {
  const today = todayKey(now);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));

  switch (preset) {
    case "yesterday": {
      const key = addDaysToKey(today, -1);
      return makeRange("yesterday", key, key, "Yesterday");
    }
    case "last7": {
      const from = addDaysToKey(today, -6);
      return makeRange("last7", from, today, "Last 7 days");
    }
    case "last30": {
      const from = addDaysToKey(today, -29);
      return makeRange("last30", from, today, "Last 30 days");
    }
    case "this-year": {
      const from = `${year}-01-01`;
      return makeRange("this-year", from, today, "This year");
    }
    case "this-month": {
      const from = `${today.slice(0, 7)}-01`;
      return makeRange(
        "this-month",
        from,
        today,
        `${formatKeyLabel(from)} – ${formatKeyLabel(today, true)}`
      );
    }
    case "last-month": {
      const prev = new Date(Date.UTC(year, month - 2, 1));
      const prevY = prev.getUTCFullYear();
      const prevM = prev.getUTCMonth() + 1;
      const from = `${prevY}-${String(prevM).padStart(2, "0")}-01`;
      const currentStart = `${year}-${String(month).padStart(2, "0")}-01`;
      const to = addDaysToKey(currentStart, -1);
      return makeRange("last-month", from, to, `${monthName(prevM)} ${prevY}`);
    }
    case "custom": {
      const to = isValidDateKey(toKeyParam) ? toKeyParam : today;
      const from = isValidDateKey(fromKeyParam) ? fromKeyParam : addDaysToKey(to, -6);
      const [safeFrom, safeTo] = from <= to ? [from, to] : [to, from];
      const label =
        safeFrom === safeTo
          ? formatKeyLabel(safeFrom, true)
          : `${formatKeyLabel(safeFrom)} – ${formatKeyLabel(safeTo, true)}`;
      return makeRange("custom", safeFrom, safeTo, label);
    }
    case "today":
    default:
      return makeRange("today", today, today, "Today");
  }
}

export function rangeForMonth(year: number, month: number): { fromKey: string; toKey: string; fromIso: string; toIso: string; label: string } {
  const from = `${year}-${String(month).padStart(2, "0")}-01`;
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const to = addDaysToKey(next, -1);
  return {
    fromKey: from,
    toKey: to,
    fromIso: keyToUtcStart(from),
    toIso: keyToUtcEndExclusive(to),
    label: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(
      new Date(Date.UTC(year, month - 1, 1))
    ),
  };
}

export function monthName(month: number): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" }).format(
    new Date(Date.UTC(2024, month - 1, 1))
  );
}

export function monthShort(month: number): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" }).format(
    new Date(Date.UTC(2024, month - 1, 1))
  );
}

/** ISO week key (e.g. 2026-W48) for a YYYY-MM-DD calendar key. */
export function isoWeekKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function isoWeekStartKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay() || 7;
  return addDaysToKey(dateKey, -(day - 1));
}

/** Local "now" formatted for datetime-local inputs in the business timezone. */
export function nowForInput(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** Convert a datetime-local value (interpreted in the business timezone) to an ISO UTC string. */
export function localInputToIso(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return new Date().toISOString();
  const [, y, m, d, hh, mm] = match.map(Number) as unknown as number[];
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let instant = guess - timeZoneOffsetMs(new Date(guess));
  instant = guess - timeZoneOffsetMs(new Date(instant));
  return new Date(instant).toISOString();
}

/** Format an ISO instant as a datetime-local value in the business timezone. */
export function isoToLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return nowForInput();
  return nowForInput(date);
}
