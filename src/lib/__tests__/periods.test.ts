import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DB_FILE = path.join(os.tmpdir(), `nexa-periods-${process.pid}-${Date.now()}.db`);
process.env.NEXA_DB_PATH = DB_FILE;

let db: import("node:sqlite").DatabaseSync;
let queries: typeof import("@/lib/services/queries");
let dates: typeof import("@/lib/dates");
let settingsService: typeof import("@/lib/services/settings");

const USER_ID = "usr_test_owner";

beforeAll(async () => {
  const dbModule = await import("@/lib/db");
  queries = await import("@/lib/services/queries");
  dates = await import("@/lib/dates");
  settingsService = await import("@/lib/services/settings");
  db = dbModule.getDb();

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, email, password_hash, name, recovery_hash, is_demo, created_at, updated_at)
     VALUES (?, ?, 'x', 'Test Owner', NULL, 0, ?, ?)`
  ).run(USER_ID, "owner@test.local", now, now);
  settingsService.getSettingsForUser(USER_ID);
});

afterAll(() => {
  try {
    (globalThis as { __nexaDb?: import("node:sqlite").DatabaseSync }).__nexaDb?.close();
  } catch {
    // ignore
  }
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.rmSync(`${DB_FILE}${suffix}`, { force: true });
    } catch {
      // ignore
    }
  }
});

interface TxnSeed {
  id: string;
  status: "completed" | "pending" | "cancelled";
  nprMinor: number;
  grossMinor: number;
  commissionMinor: number;
  payableMinor: number;
  dayKey: string;
}

function insertTransaction(seed: TxnSeed) {
  const occurred = `${seed.dayKey}T06:00:00.000Z`;
  db.prepare(
    `INSERT INTO transactions (
      id, user_id, client_ref, customer_id, customer_name, customer_phone,
      occurred_at, day_key, month_key, npr_minor, rate, gross_inr_minor,
      customer_rate, commission_inr_minor, final_payable_minor, actual_paid_minor,
      payment_method, notes, status, receipt_no, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, NULL, 'Test Customer', '', ?, ?, ?, ?, '1.6', ?, '1.615', ?, ?, ?, 'Cash', '', ?, ?, 0, ?, ?)`
  ).run(
    seed.id,
    USER_ID,
    `ref-${seed.id}`,
    occurred,
    seed.dayKey,
    seed.dayKey.slice(0, 7),
    seed.nprMinor,
    seed.grossMinor,
    seed.commissionMinor,
    seed.payableMinor,
    seed.payableMinor,
    seed.status,
    `NX-${seed.id}`,
    occurred,
    occurred
  );
}

describe("financial period rules", () => {
  beforeAll(() => {
    const today = dates.todayKey();
    insertTransaction({
      id: "txn_completed",
      status: "completed",
      nprMinor: 100_000_00,
      grossMinor: 62_500_00,
      commissionMinor: 1_250_00,
      payableMinor: 61_250_00,
      dayKey: today,
    });
    insertTransaction({
      id: "txn_pending",
      status: "pending",
      nprMinor: 200_000_00,
      grossMinor: 125_000_00,
      commissionMinor: 2_500_00,
      payableMinor: 122_500_00,
      dayKey: today,
    });
    insertTransaction({
      id: "txn_cancelled",
      status: "cancelled",
      nprMinor: 300_000_00,
      grossMinor: 187_500_00,
      commissionMinor: 3_750_00,
      payableMinor: 183_750_00,
      dayKey: today,
    });

    const monthKey = today.slice(0, 7);
    const now = new Date().toISOString();
    const insertExpense = db.prepare(
      `INSERT INTO expenses (id, user_id, category, amount_minor, currency, occurred_at, day_key, month_key, description, is_demo, created_at, updated_at)
       VALUES (?, ?, 'Rent', ?, ?, ?, ?, ?, 'test', 0, ?, ?)`
    );
    insertExpense.run("exp_npr", USER_ID, 1_000_00, "NPR", now, today, monthKey, now, now);
    insertExpense.run("exp_inr", USER_ID, 500_00, "INR", now, today, monthKey, now, now);
  });

  it("counts only completed transactions in period totals", () => {
    const today = dates.todayKey();
    const totals = queries.getPeriodTotals(USER_ID, today, today);
    expect(totals.count).toBe(1);
    expect(totals.nprMinor).toBe(100_000_00);
    expect(totals.grossInrMinor).toBe(62_500_00);
    expect(totals.commissionInrMinor).toBe(1_250_00);
    expect(totals.paidInrMinor).toBe(61_250_00);
  });

  it("excludes pending and cancelled transactions from profit", () => {
    const snapshot = queries.getProfitSnapshot(USER_ID);
    expect(snapshot.currentMonth.commissionInrMinor).toBe(1_250_00);
    expect(snapshot.currentMonth.expenseInrMinor).toBe(62_500 + 500_00);
    expect(snapshot.currentMonth.netMinor).toBe(1_250_00 - (62_500 + 500_00));
  });

  it("merges daily series with zero-filled days", () => {
    const today = dates.todayKey();
    const series = queries.getDailySeries(USER_ID, dates.addDaysToKey(today, -2), today);
    expect(series).toHaveLength(3);
    expect(series[2].dayKey).toBe(today);
    expect(series[2].commissionInrMinor).toBe(1_250_00);
    expect(series[0].commissionInrMinor).toBe(0);
  });

  it("builds a twelve-month year view including expenses", () => {
    const year = Number(dates.todayKey().slice(0, 4));
    const months = queries.getYearMonths(USER_ID, year);
    expect(months).toHaveLength(12);
    const current = months[Number(dates.todayKey().slice(5, 7)) - 1];
    expect(current.commissionInrMinor).toBe(1_250_00);
    expect(current.expenseInrMinor).toBe(62_500 + 500_00);
    expect(current.netMinor).toBe(current.commissionInrMinor - current.expenseInrMinor);
  });
});
