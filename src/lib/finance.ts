import Decimal from "decimal.js";
import type { CommissionMethod, RoundingMode } from "./constants";
import { roundMinor, toDecimal } from "./money";

export class FinanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FinanceError";
  }
}

export interface ExchangeCalcInput {
  nprMinor: number;
  /** Market rate in NPR per INR (e.g. 1.6). */
  rate: string;
  /** Rate quoted to the customer in NPR per INR, including batta (e.g. 1.615). */
  customerRate: string;
  rounding?: RoundingMode;
}

export interface ExchangeCalcResult {
  nprMinor: number;
  grossInrMinor: number;
  commissionInrMinor: number;
  payableInrMinor: number;
  rate: string;
  customerRate: string;
}

/**
 * NPR → INR exchange with batta.
 * Rates are NPR per INR: 1,000 NPR @ 1.6 = ₹625 at market. The customer is quoted
 * a higher rate (1.615), so 1,000 NPR pays out ₹619.20 — the ₹5.80 difference is
 * the business commission.
 * Gross INR = NPR ÷ market rate
 * Customer receives = NPR ÷ customer rate
 * Commission = Gross INR − Customer receives
 */
export function computeExchange(input: ExchangeCalcInput): ExchangeCalcResult {
  const { nprMinor, rounding = "half-up" } = input;
  if (!Number.isSafeInteger(nprMinor) || nprMinor <= 0) {
    throw new FinanceError("NPR amount must be greater than zero.");
  }
  const rate = toDecimal(input.rate);
  if (!rate || rate.lte(0) || rate.gt(10)) {
    throw new FinanceError("Exchange rate must be a valid positive number (NPR per INR).");
  }
  const customerRate = toDecimal(input.customerRate);
  if (!customerRate || customerRate.lte(0) || customerRate.gt(10)) {
    throw new FinanceError("Customer rate must be a valid positive number (NPR per INR).");
  }
  if (customerRate.lt(rate)) {
    throw new FinanceError("Customer rate cannot be lower than the market rate.");
  }

  const grossInrMinor = roundMinor(new Decimal(nprMinor).div(rate), rounding);
  const payableInrMinor = roundMinor(new Decimal(nprMinor).div(customerRate), rounding);
  const commissionInrMinor = grossInrMinor - payableInrMinor;

  return {
    nprMinor,
    grossInrMinor,
    commissionInrMinor,
    payableInrMinor,
    rate: rate.toFixed(),
    customerRate: customerRate.toFixed(),
  };
}

/** INR equivalent in minor units for an expense amount of the given currency. */
export function expenseToInrMinor(
  amountMinor: number,
  currency: "NPR" | "INR",
  rate: string,
  rounding: RoundingMode = "half-up"
): number {
  if (currency === "INR") return amountMinor;
  const rateDec = toDecimal(rate) ?? new Decimal("1.6");
  if (rateDec.lte(0)) return 0;
  return roundMinor(new Decimal(amountMinor).div(rateDec), rounding);
}

export function inrToNprMinor(amountMinor: number, rate: string, rounding: RoundingMode = "half-up"): number {
  const rateDec = toDecimal(rate);
  if (!rateDec || rateDec.lte(0)) return 0;
  return roundMinor(new Decimal(amountMinor).mul(rateDec), rounding);
}

export function sumMinor(...values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export function computeNetProfit(commissionInrMinor: number, expenseInrMinor: number): number {
  return commissionInrMinor - expenseInrMinor;
}

export interface PairExchangeInput {
  amountFromMinor: number;
  /** Market reference rate: units of FROM per 1 unit of TO. */
  marketRate: string;
  /** Business/customer rate quoted to the customer, same convention. Required in batta mode. */
  customerRate?: string;
  /** Commission mode: batta (customer rate spread) or percentage (deduction from gross). Defaults to batta. */
  commissionMethod?: CommissionMethod;
  /** Commission percentage (0 < pct < 100). Required in percentage mode. */
  commissionPercent?: string;
  /**
   * "divide" (default) quotes the rate as units of FROM per 1 TO.
   * "multiply" quotes the rate as units of TO per 1 FROM (INR → NPR: NPR per INR),
   * so Gross TO = FROM amount × market rate.
   */
  rateMode?: "divide" | "multiply";
  rounding?: RoundingMode;
}

export interface PairExchangeResult {
  amountFromMinor: number;
  grossToMinor: number;
  payableToMinor: number;
  commissionToMinor: number;
  marketRate: string;
  /** In percentage mode this is the effective customer rate implied by the payable amount. */
  customerRate: string;
  commissionMethod: CommissionMethod;
  commissionPercent: string | null;
}

/**
 * Generic exchange for any pair FROM → TO.
 * Rate = units of FROM per 1 unit of TO (NPR per INR = 1.60).
 *
 * Mode A — batta (default):
 *   Gross TO = FROM amount ÷ market rate
 *   Customer receives = FROM amount ÷ customer rate
 *   Commission (in TO) = Gross TO − Customer receives
 *   For NPR → INR this is identical to computeExchange.
 *
 * Mode B — percentage commission deduction:
 *   Gross TO = FROM amount ÷ market rate
 *   Commission (in TO) = Gross TO × percent ÷ 100
 *   Customer receives = Gross TO − Commission
 *   The effective customer rate is derived from the payable amount.
 *
 * Multiply mode (rateMode = "multiply", used for INR → NPR where rates are NPR per INR):
 *   Gross TO = FROM amount × market rate
 *   Batta mode: Customer receives = FROM amount × customer rate; batta = Customer receives − Gross TO
 */
export function computePairExchange(input: PairExchangeInput): PairExchangeResult {
  const { amountFromMinor, rounding = "half-up", rateMode = "divide" } = input;
  const multiply = rateMode === "multiply";
  const method: CommissionMethod = input.commissionMethod ?? "batta";
  if (!Number.isSafeInteger(amountFromMinor) || amountFromMinor <= 0) {
    throw new FinanceError("Amount must be greater than zero.");
  }
  const marketRate = toDecimal(input.marketRate);
  if (!marketRate || marketRate.lte(0)) {
    throw new FinanceError("Market rate must be a valid positive number.");
  }
  const grossToMinor = roundMinor(
    multiply ? new Decimal(amountFromMinor).mul(marketRate) : new Decimal(amountFromMinor).div(marketRate),
    rounding
  );

  if (method === "percentage") {
    const pct = toDecimal(input.commissionPercent ?? "");
    if (!pct || pct.lte(0) || pct.gte(100)) {
      throw new FinanceError("Commission percentage must be greater than 0 and less than 100.");
    }
    const commissionToMinor = roundMinor(new Decimal(grossToMinor).mul(pct).div(100), rounding);
    const payableToMinor = grossToMinor - commissionToMinor;
    if (payableToMinor <= 0) {
      throw new FinanceError("Commission percentage leaves no payable amount.");
    }
    const effectiveRate = multiply
      ? new Decimal(payableToMinor).div(amountFromMinor)
      : new Decimal(amountFromMinor).div(payableToMinor);
    const roundedEffectiveRate = effectiveRate.toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
    return {
      amountFromMinor,
      grossToMinor,
      payableToMinor,
      commissionToMinor,
      marketRate: marketRate.toFixed(),
      customerRate: roundedEffectiveRate.toFixed(),
      commissionMethod: "percentage",
      commissionPercent: pct.toFixed(),
    };
  }

  const customerRate = toDecimal(input.customerRate ?? "");
  if (!customerRate || customerRate.lte(0)) {
    throw new FinanceError("Customer rate must be a valid positive number.");
  }
  if (customerRate.lt(marketRate)) {
    throw new FinanceError("Customer rate cannot be lower than the market rate.");
  }
  const payableToMinor = roundMinor(
    multiply
      ? new Decimal(amountFromMinor).mul(customerRate)
      : new Decimal(amountFromMinor).div(customerRate),
    rounding
  );
  // In multiply mode the customer rate is quoted above market, so batta is added to the gross.
  const commissionToMinor = multiply
    ? payableToMinor - grossToMinor
    : grossToMinor - payableToMinor;

  return {
    amountFromMinor,
    grossToMinor,
    payableToMinor,
    commissionToMinor,
    marketRate: marketRate.toFixed(),
    customerRate: customerRate.toFixed(),
    commissionMethod: "batta",
    commissionPercent: null,
  };
}

/** Convert a minor amount between any two currencies using per-USD reference rates. */
export function convertCurrencyMinor(
  amountMinor: number,
  from: string,
  to: string,
  perUsd: Record<string, number>,
  rounding: RoundingMode = "half-up"
): number | null {
  if (from === to) return amountMinor;
  const fromRate = perUsd[from];
  const toRate = perUsd[to];
  if (!fromRate || !toRate || fromRate <= 0 || toRate <= 0) return null;
  return roundMinor(new Decimal(amountMinor).mul(toRate).div(fromRate), rounding);
}
