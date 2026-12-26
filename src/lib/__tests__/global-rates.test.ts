import { describe, expect, it } from "vitest";
import {
  computeExchange,
  computePairExchange,
  convertCurrencyMinor,
  FinanceError,
} from "@/lib/finance";
import { parseGenericRate } from "@/lib/money";
import {
  formatPairRate,
  inverseBusinessRate,
  invertRate,
  rateForPairFromUsd,
  unitLabel,
} from "@/lib/rates";

describe("computePairExchange", () => {
  it("matches the legacy NPR→INR example (100,000 NPR @ 1.6 / 1.615)", () => {
    const result = computePairExchange({
      amountFromMinor: 10_000_000,
      marketRate: "1.6",
      customerRate: "1.615",
    });
    expect(result.grossToMinor).toBe(6_250_000); // ₹62,500.00
    expect(result.payableToMinor).toBe(6_191_950); // ₹61,919.50
    expect(result.commissionToMinor).toBe(58_050); // ₹580.50

    const legacy = computeExchange({
      nprMinor: 10_000_000,
      rate: "1.6",
      customerRate: "1.615",
    });
    expect(result.grossToMinor).toBe(legacy.grossInrMinor);
    expect(result.payableToMinor).toBe(legacy.payableInrMinor);
    expect(result.commissionToMinor).toBe(legacy.commissionInrMinor);
  });

  it("computes a generic pair such as USD → INR", () => {
    const result = computePairExchange({
      amountFromMinor: 10_000, // 100.00 USD
      marketRate: "0.5",
      customerRate: "0.51",
    });
    expect(result.grossToMinor).toBe(20_000);
    expect(result.payableToMinor).toBe(19_608);
    expect(result.commissionToMinor).toBe(392);
  });

  it("rejects a customer rate below the market rate", () => {
    expect(() =>
      computePairExchange({ amountFromMinor: 10_000, marketRate: "1.6", customerRate: "1.59" })
    ).toThrow(FinanceError);
  });
});

describe("rate helpers", () => {
  it("derives NPR→INR from per-USD rates", () => {
    const perUsd = { NPR: 147.951813, INR: 92.470696, USD: 1 };
    const rate = rateForPairFromUsd(perUsd, "NPR", "INR");
    expect(rate).toBe("1.59998594");
    expect(Number(rate)).toBeCloseTo(1.6, 2);
    expect(rateForPairFromUsd(perUsd, "USD", "USD")).toBe("1");
    expect(rateForPairFromUsd(perUsd, "EUR", "INR")).toBeNull();
  });

  it("inverts a rate automatically", () => {
    expect(invertRate("1.6")).toBe("0.625");
    expect(invertRate("0")).toBeNull();
  });

  it("preserves the batta spread when inverting a business rate", () => {
    // Forward market 1.6, business 1.615 → reverse business = 1.615 / 1.6²
    expect(inverseBusinessRate("1.6", "1.615")).toBe("0.63085938");
    expect(inverseBusinessRate("1.6", "1.5")).toBeNull();
  });

  it("formats pair rates without noisy zeros", () => {
    expect(formatPairRate("1.60000000")).toBe("1.6");
    expect(formatPairRate("147.951813")).toBe("147.95");
    expect(formatPairRate("0.01129944")).toBe("0.011299");
    expect(formatPairRate("0.00000001")).toBe("0.00000001");
    expect(formatPairRate(null)).toBe("—");
    expect(unitLabel("NPR", "INR", "1.6")).toBe("1 INR = 1.6 NPR");
  });

  it("accepts global-scale rates without the NPR cap", () => {
    expect(parseGenericRate("1.615", "custom rate")).toEqual({ ok: true, value: "1.615" });
    expect(parseGenericRate("15.5", "market rate").ok).toBe(true);
    expect(parseGenericRate("0", "market rate").ok).toBe(false);
    expect(parseGenericRate("abc", "market rate").ok).toBe(false);
  });

  it("converts minor amounts between currencies via per-USD rates", () => {
    const perUsd = { USD: 1, INR: 88.5, NPR: 141.6 };
    expect(convertCurrencyMinor(10_000, "USD", "INR", perUsd)).toBe(885_000);
    expect(convertCurrencyMinor(500_000, "INR", "USD", perUsd)).toBe(5_650);
    expect(convertCurrencyMinor(10_000, "USD", "USD", perUsd)).toBe(10_000);
    expect(convertCurrencyMinor(10_000, "USD", "EUR", perUsd)).toBeNull();
  });
});
