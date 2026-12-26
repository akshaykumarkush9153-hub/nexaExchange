import Decimal from "decimal.js";
import type { RoundingMode } from "./constants";

Decimal.set({ precision: 40 });

/** 1 NPR / 1 INR is stored as 100 minor units (paisa). */
export const MINOR_PER_UNIT = 100;

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

export function toDecimal(value: Decimal.Value | null | undefined): Decimal | null {
  if (value === null || value === undefined || value === "") return null;
  try {
    const d = new Decimal(value as Decimal.Value);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

export function minorToDecimal(minor: number): Decimal {
  return new Decimal(minor).div(MINOR_PER_UNIT);
}

export function roundMinor(value: Decimal, mode: RoundingMode = "half-up"): number {
  if (!value.isFinite()) return 0;
  const rounding =
    mode === "down" ? Decimal.ROUND_DOWN : mode === "up" ? Decimal.ROUND_UP : Decimal.ROUND_HALF_UP;
  return value.toDecimalPlaces(0, rounding).toNumber();
}

function cleanNumeric(raw: string): string {
  return raw.replace(/[\s,_]/g, "");
}

export function parseAmountToMinor(raw: string, maxDecimals = 2): ParseResult<number> {
  const cleaned = cleanNumeric(raw);
  if (!cleaned) return { ok: false, error: "Enter an amount." };
  if (!/^\d{1,13}(\.\d{1,6})?$/.test(cleaned)) {
    return { ok: false, error: "Enter a valid number (digits only, up to 2 decimals)." };
  }
  const amount = new Decimal(cleaned);
  if (amount.lte(0)) return { ok: false, error: "Amount must be greater than zero." };
  if (amount.decimalPlaces() > maxDecimals) {
    return { ok: false, error: `Use at most ${maxDecimals} decimal places.` };
  }
  const minor = amount.mul(MINOR_PER_UNIT);
  if (!minor.isInteger() || !Number.isSafeInteger(minor.toNumber())) {
    return { ok: false, error: "Amount is too large." };
  }
  return { ok: true, value: minor.toNumber() };
}

export function parseRate(raw: string, label = "exchange rate"): ParseResult<string> {
  const cleaned = cleanNumeric(raw);
  const title = label.charAt(0).toUpperCase() + label.slice(1);
  if (!cleaned) return { ok: false, error: `Enter the ${label}.` };
  if (!/^\d{1,2}(\.\d{1,6})?$/.test(cleaned)) {
    return { ok: false, error: `${title} must be a decimal number (up to 6 decimals).` };
  }
  const rate = new Decimal(cleaned);
  if (rate.lte(0)) return { ok: false, error: `${title} must be greater than zero.` };
  if (rate.gt(10)) {
    return { ok: false, error: `${title} is too high. Expected something like 1.6 NPR per INR.` };
  }
  return { ok: true, value: rate.toFixed() };
}

/** Rate parser for any global currency pair (values can be very small or very large). */
export function parseGenericRate(raw: string, label = "exchange rate"): ParseResult<string> {
  const cleaned = cleanNumeric(raw);
  const title = label.charAt(0).toUpperCase() + label.slice(1);
  if (!cleaned) return { ok: false, error: `Enter the ${label}.` };
  if (!/^\d{1,9}(\.\d{1,10})?$/.test(cleaned)) {
    return { ok: false, error: `${title} must be a positive decimal number.` };
  }
  const rate = new Decimal(cleaned);
  if (rate.lte(0)) return { ok: false, error: `${title} must be greater than zero.` };
  return { ok: true, value: rate.toFixed() };
}

export function parsePositiveInt(raw: string): ParseResult<number> {
  const cleaned = cleanNumeric(raw);
  if (!/^\d{1,4}$/.test(cleaned)) return { ok: false, error: "Enter a whole number." };
  return { ok: true, value: Number(cleaned) };
}

export function formatMinorValue(
  minor: number,
  currency: string,
  precision: number,
  opts: { withSymbol?: boolean; signed?: boolean } = {}
): string {
  const { withSymbol = true, signed = false } = opts;
  const decimals = Math.min(Math.max(precision, 0), 4);
  const value = new Decimal(minor).div(MINOR_PER_UNIT);
  const negative = value.lt(0);
  const abs = value.abs();
  const formatted = abs.toNumber().toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const code = currency.toUpperCase();
  const symbol = code === "INR" ? "₹" : code === "NPR" ? "NPR " : `${code} `;
  const sign = negative ? "-" : signed && value.gt(0) ? "+" : "";
  return withSymbol ? `${sign}${symbol}${formatted}` : `${sign}${formatted}`;
}
