import Decimal from "decimal.js";
import { toDecimal } from "./money";

/**
 * Rate convention used across the global rate system:
 * For a pair FROM → TO, the rate is "units of FROM per 1 unit of TO".
 * Example: NPR → INR at 1.60 means 1 INR = 1.60 NPR.
 * Amount in TO = Amount in FROM ÷ rate.
 * Amount in FROM = Amount in TO × rate.
 */

export function rateForPairFromUsd(
  perUsd: Record<string, number>,
  from: string,
  to: string
): string | null {
  const fromRate = perUsd[from];
  const toRate = perUsd[to];
  if (!fromRate || !toRate || fromRate <= 0 || toRate <= 0) return null;
  if (from === to) return "1";
  return new Decimal(fromRate).div(toRate).toDecimalPlaces(8).toFixed();
}

export function invertRate(rate: string): string | null {
  const dec = toDecimal(rate);
  if (!dec || dec.lte(0)) return null;
  return new Decimal(1).div(dec).toDecimalPlaces(8).toFixed();
}

/**
 * Inverse business rate keeping the same customer spread (batta).
 * If forward market = m and business = b (b ≥ m), the reverse pair quotes
 * m' = 1/m and b' = b / m² so the customer still receives proportionally less.
 */
export function inverseBusinessRate(marketRate: string, businessRate: string): string | null {
  const market = toDecimal(marketRate);
  const business = toDecimal(businessRate);
  if (!market || !business || market.lte(0) || business.lte(0)) return null;
  if (business.lt(market)) return null;
  return business.div(market.mul(market)).toDecimalPlaces(8).toFixed();
}

/** Human friendly rate: trims noise while keeping small rates meaningful. */
export function formatPairRate(rate: string | null | undefined): string {
  const dec = toDecimal(rate ?? "");
  if (!dec || dec.lte(0)) return "—";
  const abs = dec.abs();
  let text: string;
  if (abs.gte(100)) text = dec.toFixed(2);
  else if (abs.gte(1)) text = dec.toDecimalPlaces(4).toFixed();
  else if (abs.gte(0.01)) text = dec.toDecimalPlaces(6).toFixed();
  else text = dec.toDecimalPlaces(8).toFixed();
  return text.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}

export function pairText(from: string, to: string): string {
  return `${from} → ${to}`;
}

/** "1 INR = 1.60 NPR" style unit label for the FROM → TO pair. */
export function unitLabel(from: string, to: string, rate: string | null | undefined): string {
  return `1 ${to} = ${formatPairRate(rate)} ${from}`;
}

/** INR → NPR quotes the rate as NPR per 1 INR and multiplies the INR amount. */
export function isMultiplyRatePair(from: string, to: string): boolean {
  return from === "INR" && to === "NPR";
}

/** Unit label that follows the quote direction of the pair (NPR per INR for INR → NPR). */
export function pairUnitLabel(from: string, to: string, rate: string | null | undefined): string {
  if (isMultiplyRatePair(from, to)) return `1 ${from} = ${formatPairRate(rate)} ${to}`;
  return unitLabel(from, to, rate);
}

/** "1.6 NPR per INR" style rate caption for the pair. */
export function pairRateText(from: string, to: string, rate: string | null | undefined): string {
  if (isMultiplyRatePair(from, to)) return `${formatPairRate(rate)} ${to} per ${from}`;
  return `${formatPairRate(rate)} ${from} per ${to}`;
}

export function rateDeltaPct(customRate: string, marketRate: string | null | undefined): number | null {
  const custom = toDecimal(customRate);
  const market = toDecimal(marketRate ?? "");
  if (!custom || !market || market.lte(0)) return null;
  return custom.minus(market).div(market).mul(100).toNumber();
}
