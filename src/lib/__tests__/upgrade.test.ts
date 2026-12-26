import { describe, expect, it } from "vitest";
import { computePairExchange, FinanceError } from "@/lib/finance";
import { presetRange } from "@/lib/dates";
import { pairRateText, pairUnitLabel, isMultiplyRatePair } from "@/lib/rates";
import { computeTransaction } from "@/lib/services/transactions";

const rupees = (minor: number) => minor / 100;

describe("mode A — customer rate with batta (unchanged)", () => {
  it("keeps the reference example exact", () => {
    const result = computePairExchange({
      amountFromMinor: 100_000_00,
      marketRate: "1.6",
      customerRate: "1.615",
      commissionMethod: "batta",
    });
    expect(rupees(result.grossToMinor)).toBe(62_500);
    expect(rupees(result.payableToMinor)).toBe(61_919.5);
    expect(rupees(result.commissionToMinor)).toBe(580.5);
    expect(result.commissionMethod).toBe("batta");
    expect(result.commissionPercent).toBeNull();
    expect(result.customerRate).toBe("1.615");
  });

  it("defaults to batta when no method is given", () => {
    const result = computePairExchange({ amountFromMinor: 100_000_00, marketRate: "1.6", customerRate: "1.615" });
    expect(result.payableToMinor).toBe(6_191_950);
    expect(result.commissionMethod).toBe("batta");
  });
});

describe("mode B — percentage commission deduction", () => {
  it("matches the specification example (100,000 NPR, market 1.6, 2%)", () => {
    const result = computePairExchange({
      amountFromMinor: 100_000_00,
      marketRate: "1.6",
      commissionMethod: "percentage",
      commissionPercent: "2",
    });
    expect(rupees(result.grossToMinor)).toBe(62_500);
    expect(rupees(result.commissionToMinor)).toBe(1_250);
    expect(rupees(result.payableToMinor)).toBe(61_250);
    expect(result.payableToMinor).toBe(result.grossToMinor - result.commissionToMinor);
    expect(result.commissionMethod).toBe("percentage");
    expect(result.commissionPercent).toBe("2");
  });

  it("derives an effective customer rate from the payable amount", () => {
    const result = computePairExchange({
      amountFromMinor: 100_000_00,
      marketRate: "1.6",
      commissionMethod: "percentage",
      commissionPercent: "2",
    });
    // 100,000 / 61,250 = 1.632653...
    expect(result.customerRate).toBe("1.632653");
  });

  it("supports decimal percentages and any pair", () => {
    const result = computePairExchange({
      amountFromMinor: 100_00,
      marketRate: "82",
      commissionMethod: "percentage",
      commissionPercent: "2.5",
    });
    // 100 / 82 = 1.219512 USD -> 122 minor; 2.5% = 3.05 -> 3 minor; payable 119 minor
    expect(result.grossToMinor).toBe(122);
    expect(result.commissionToMinor).toBe(3);
    expect(result.payableToMinor).toBe(119);
  });

  it("applies the configured rounding to commission", () => {
    const halfUp = computePairExchange({
      amountFromMinor: 10_000,
      marketRate: "1.6",
      commissionMethod: "percentage",
      commissionPercent: "2.5",
      rounding: "half-up",
    });
    const down = computePairExchange({
      amountFromMinor: 10_000,
      marketRate: "1.6",
      commissionMethod: "percentage",
      commissionPercent: "2.5",
      rounding: "down",
    });
    expect(halfUp.grossToMinor).toBe(6_250);
    expect(halfUp.commissionToMinor).toBe(156);
    expect(down.commissionToMinor).toBe(156);
  });

  it("rejects percentages outside (0, 100)", () => {
    const base = { amountFromMinor: 100_00, marketRate: "1.6", commissionMethod: "percentage" as const };
    expect(() => computePairExchange({ ...base, commissionPercent: "0" })).toThrow(FinanceError);
    expect(() => computePairExchange({ ...base, commissionPercent: "100" })).toThrow(FinanceError);
    expect(() => computePairExchange({ ...base, commissionPercent: "-2" })).toThrow(FinanceError);
    expect(() => computePairExchange({ ...base, commissionPercent: "" })).toThrow(FinanceError);
    expect(() => computePairExchange({ ...base, commissionPercent: "abc" })).toThrow(FinanceError);
  });

  it("does not require or use the customer rate", () => {
    const result = computePairExchange({
      amountFromMinor: 100_000_00,
      marketRate: "1.6",
      customerRate: "1.615",
      commissionMethod: "percentage",
      commissionPercent: "2",
    });
    expect(result.payableToMinor).toBe(6_125_000);
  });
});

describe("INR → NPR (rate multiplies, NPR per 1 INR)", () => {
  it("multiplies the INR amount: 1000 × 1.6 = 1600 NPR", () => {
    const result = computePairExchange({
      amountFromMinor: 1000_00,
      marketRate: "1.6",
      customerRate: "1.6",
      rateMode: "multiply",
    });
    expect(rupees(result.grossToMinor)).toBe(1600);
    expect(rupees(result.payableToMinor)).toBe(1600);
    expect(result.commissionToMinor).toBe(0);
  });

  it("multiplies by the customer rate including batta: 1000 × 1.614 = 1614 NPR", () => {
    const result = computePairExchange({
      amountFromMinor: 1000_00,
      marketRate: "1.6",
      customerRate: "1.614",
      rateMode: "multiply",
    });
    expect(rupees(result.grossToMinor)).toBe(1600);
    expect(rupees(result.payableToMinor)).toBe(1614);
    expect(rupees(result.commissionToMinor)).toBe(14);
    expect(result.customerRate).toBe("1.614");
  });

  it("keeps default 1.6 / 1.615 working with multiplication", () => {
    const result = computePairExchange({
      amountFromMinor: 1000_00,
      marketRate: "1.6",
      customerRate: "1.615",
      rateMode: "multiply",
    });
    expect(rupees(result.grossToMinor)).toBe(1600);
    expect(rupees(result.payableToMinor)).toBe(1615);
    expect(rupees(result.commissionToMinor)).toBe(15);
  });

  it("percentage mode deducts from the multiplied gross", () => {
    const result = computePairExchange({
      amountFromMinor: 1000_00,
      marketRate: "1.6",
      commissionMethod: "percentage",
      commissionPercent: "2",
      rateMode: "multiply",
    });
    expect(rupees(result.grossToMinor)).toBe(1600);
    expect(rupees(result.commissionToMinor)).toBe(32);
    expect(rupees(result.payableToMinor)).toBe(1568);
    expect(result.customerRate).toBe("1.568");
  });

  it("rejects a customer rate below the market rate", () => {
    expect(() =>
      computePairExchange({
        amountFromMinor: 1000_00,
        marketRate: "1.6",
        customerRate: "1.59",
        rateMode: "multiply",
      })
    ).toThrow(FinanceError);
  });

  it("labels the pair as NPR per INR and stores the multiplied snapshot", () => {
    expect(isMultiplyRatePair("INR", "NPR")).toBe(true);
    expect(isMultiplyRatePair("NPR", "INR")).toBe(false);
    expect(pairUnitLabel("INR", "NPR", "1.6")).toBe("1 INR = 1.6 NPR");
    expect(pairRateText("INR", "NPR", "1.6")).toBe("1.6 NPR per INR");
    expect(pairUnitLabel("NPR", "INR", "1.6")).toBe("1 INR = 1.6 NPR");

    const computed = computeTransaction(
      {
        fromCurrency: "INR",
        toCurrency: "NPR",
        amountFrom: "1000",
        rate: "1.6",
        customerRate: "1.615",
        actualPaidAmount: null,
        status: "completed",
      },
      { rounding_mode: "half-up" },
      { INR: 100, NPR: 160, USD: 1 }
    );
    expect(computed.toGrossMinor).toBe(160_000);
    expect(computed.toPayableMinor).toBe(161_500);
    expect(computed.commissionToMinor).toBe(1_500);
    expect(computed.rate).toBe("1.6");
    expect(computed.customerRate).toBe("1.615");
    expect(computed.nprMinor).toBe(0);
    expect(computed.grossInrMinor).toBe(100_000);
    expect(computed.finalPayableMinor).toBe(100_938);
    expect(computed.commissionInrMinor).toBe(938);
  });
});

describe("date presets", () => {
  const now = new Date("2026-12-19T10:00:00.000Z");

  it("last30 spans 30 days ending today", () => {
    const range = presetRange("last30", undefined, undefined, now);
    expect(range.preset).toBe("last30");
    expect(range.fromKey).toBe("2026-11-20");
    expect(range.toKey).toBe("2026-12-19");
    expect(range.label).toBe("Last 30 days");
  });

  it("this-year starts on January 1", () => {
    const range = presetRange("this-year", undefined, undefined, now);
    expect(range.fromKey).toBe("2026-01-01");
    expect(range.toKey).toBe("2026-12-19");
  });

  it("last7 spans 7 days and yesterday is a single day", () => {
    expect(presetRange("last7", undefined, undefined, now).fromKey).toBe("2026-12-13");
    const yesterday = presetRange("yesterday", undefined, undefined, now);
    expect(yesterday.fromKey).toBe("2026-12-18");
    expect(yesterday.toKey).toBe("2026-12-18");
  });
});
