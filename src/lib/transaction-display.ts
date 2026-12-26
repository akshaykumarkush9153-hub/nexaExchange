import type { CommissionMethod } from "./constants";
import type { TransactionRow } from "./types";

export interface TransactionDisplay {
  fromCurrency: string;
  toCurrency: string;
  isLegacyPair: boolean;
  fromMinor: number;
  grossToMinor: number;
  payableToMinor: number;
  actualPaidToMinor: number;
  commissionToMinor: number;
  marketRate: string;
  businessRate: string;
  commissionMethod: CommissionMethod;
  commissionPercent: string | null;
}

/** Generic pair view of a transaction row, with legacy NPR→INR rows mapping 1:1. */
export function transactionDisplay(txn: TransactionRow): TransactionDisplay {
  const fromCurrency = txn.from_currency ?? "NPR";
  const toCurrency = txn.to_currency ?? "INR";
  const fromMinor = txn.from_minor ?? txn.npr_minor;
  const commissionToMinor = txn.commission_to_minor ?? txn.commission_inr_minor;
  const grossToMinor = txn.to_gross_minor ?? txn.gross_inr_minor;
  const actualPaidToMinor = txn.to_actual_paid_minor ?? txn.actual_paid_minor;
  const commissionMethod: CommissionMethod =
    txn.commission_method === "percentage" ? "percentage" : "batta";
  const isMultiplyPair = fromCurrency === "INR" && toCurrency === "NPR";
  // INR → NPR batta quotes the customer rate above market, so batta is added to gross.
  const payableToMinor =
    isMultiplyPair && commissionMethod === "batta"
      ? grossToMinor + commissionToMinor
      : grossToMinor - commissionToMinor;
  return {
    fromCurrency,
    toCurrency,
    isLegacyPair: fromCurrency === "NPR" && toCurrency === "INR",
    fromMinor,
    grossToMinor,
    payableToMinor,
    actualPaidToMinor,
    commissionToMinor,
    marketRate: txn.market_rate ?? txn.rate,
    businessRate: txn.business_rate ?? txn.customer_rate,
    commissionMethod,
    commissionPercent: commissionMethod === "percentage" ? txn.commission_percent ?? null : null,
  };
}

/** Human label for the commission applied to a transaction. */
export function commissionLabel(display: Pick<TransactionDisplay, "commissionMethod" | "commissionPercent">): string {
  if (display.commissionMethod === "percentage") {
    return `Commission ${display.commissionPercent ?? "0"}%`;
  }
  return "Batta (commission)";
}
