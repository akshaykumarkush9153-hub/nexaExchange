import { describe, expect, it } from "vitest";
import { computeExchange, expenseToInrMinor, FinanceError, inrToNprMinor } from "@/lib/finance";
import { parseAmountToMinor, parseRate, roundMinor } from "@/lib/money";
import Decimal from "decimal.js";

const rupees = (minor: number) => minor / 100;

describe("NPR → INR calculation with batta", () => {
  it("matches the specification example (100,000 NPR @ 1.6 market, 1.615 customer)", () => {
    const result = computeExchange({ nprMinor: 100_000_00, rate: "1.6", customerRate: "1.615" });
    expect(rupees(result.grossInrMinor)).toBe(62_500);
    expect(rupees(result.payableInrMinor)).toBe(61_919.5);
    expect(rupees(result.commissionInrMinor)).toBe(580.5);
    expect(result.payableInrMinor).toBe(result.grossInrMinor - result.commissionInrMinor);
  });

  it("matches the shopkeeper example (1,000 NPR @ 1.6 / 1.615)", () => {
    const result = computeExchange({ nprMinor: 1000_00, rate: "1.6", customerRate: "1.615" });
    // 1,000 / 1.6 = ₹625 actual; 1,000 / 1.615 = ₹619.20 paid out; ₹5.80 batta.
    expect(result.grossInrMinor).toBe(62_500);
    expect(result.payableInrMinor).toBe(61_920);
    expect(result.commissionInrMinor).toBe(580);
  });

  it("keeps gross and payable rounding independent", () => {
    const result = computeExchange({ nprMinor: 1, rate: "2", customerRate: "3" });
    // 0.01 NPR: 1/2 = 0.5 paisa -> 1; 1/3 = 0.333 -> 0
    expect(result.grossInrMinor).toBe(1);
    expect(result.payableInrMinor).toBe(0);
    expect(result.commissionInrMinor).toBe(1);
  });

  it("supports quoting at the market rate (no batta)", () => {
    const result = computeExchange({ nprMinor: 5_000_00, rate: "1.6", customerRate: "1.6" });
    expect(result.commissionInrMinor).toBe(0);
    expect(result.payableInrMinor).toBe(result.grossInrMinor);
  });

  it("rejects invalid inputs", () => {
    expect(() => computeExchange({ nprMinor: 0, rate: "1.6", customerRate: "1.615" })).toThrow(FinanceError);
    expect(() => computeExchange({ nprMinor: -100, rate: "1.6", customerRate: "1.615" })).toThrow(FinanceError);
    expect(() => computeExchange({ nprMinor: 100_00, rate: "0", customerRate: "1.615" })).toThrow(FinanceError);
    expect(() => computeExchange({ nprMinor: 100_00, rate: "1.6", customerRate: "11" })).toThrow(FinanceError);
    expect(() => computeExchange({ nprMinor: 100_00, rate: "1.6", customerRate: "-1" })).toThrow(FinanceError);
  });

  it("rejects a customer rate below the market rate", () => {
    expect(() => computeExchange({ nprMinor: 100_00, rate: "1.615", customerRate: "1.6" })).toThrow(
      /Customer rate cannot be lower than the market rate/
    );
  });
});

describe("rounding modes", () => {
  it("half-up, down and up round 0.5 paisa predictably", () => {
    const value = new Decimal("10.5");
    expect(roundMinor(value, "half-up")).toBe(11);
    expect(roundMinor(value, "down")).toBe(10);
    expect(roundMinor(value, "up")).toBe(11);

    const below = new Decimal("10.4");
    expect(roundMinor(below, "half-up")).toBe(10);
    expect(roundMinor(below, "up")).toBe(11);
    expect(roundMinor(below, "down")).toBe(10);
  });

  it("applies the configured rounding to gross INR", () => {
    // 1 NPR / 1.6 = 0.625 INR = 62.5 paisa
    const halfUp = computeExchange({ nprMinor: 100, rate: "1.6", customerRate: "1.6", rounding: "half-up" });
    const down = computeExchange({ nprMinor: 100, rate: "1.6", customerRate: "1.6", rounding: "down" });
    const up = computeExchange({ nprMinor: 100, rate: "1.6", customerRate: "1.6", rounding: "up" });
    expect(halfUp.grossInrMinor).toBe(63);
    expect(down.grossInrMinor).toBe(62);
    expect(up.grossInrMinor).toBe(63);
  });
});

describe("input parsing", () => {
  it("parses amounts into minor units", () => {
    expect(parseAmountToMinor("100,000")).toEqual({ ok: true, value: 10_000_000 });
    expect(parseAmountToMinor("1000.50")).toEqual({ ok: true, value: 100_050 });
    expect(parseAmountToMinor(" 0.01 ")).toEqual({ ok: true, value: 1 });
  });

  it("rejects invalid amounts", () => {
    expect(parseAmountToMinor("").ok).toBe(false);
    expect(parseAmountToMinor("0").ok).toBe(false);
    expect(parseAmountToMinor("-5").ok).toBe(false);
    expect(parseAmountToMinor("10.123").ok).toBe(false);
    expect(parseAmountToMinor("abc").ok).toBe(false);
  });

  it("validates NPR-per-INR rates", () => {
    expect(parseRate("1.6")).toEqual({ ok: true, value: "1.6" });
    expect(parseRate("1.615").ok).toBe(true);
    expect(parseRate("0").ok).toBe(false);
    expect(parseRate("11").ok).toBe(false);
    expect(parseRate("1.1234567").ok).toBe(false);
    expect(parseRate("-1").ok).toBe(false);
    expect(parseRate("", "customer rate").ok).toBe(false);
  });
});

describe("currency conversions", () => {
  it("converts NPR expense to INR at the market rate", () => {
    expect(expenseToInrMinor(100_00, "NPR", "1.6")).toBe(6_250);
    expect(expenseToInrMinor(100_00, "INR", "1.6")).toBe(100_00);
  });

  it("converts INR back to NPR", () => {
    expect(inrToNprMinor(6_250, "1.6")).toBe(100_00);
  });
});
