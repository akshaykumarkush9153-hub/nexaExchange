import Decimal from "decimal.js";
import type { RoundingMode } from "./constants";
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
