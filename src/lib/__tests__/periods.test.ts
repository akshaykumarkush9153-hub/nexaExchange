import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.NEXA_TEST_DATABASE_URL;
if (TEST_DB) process.env.DATABASE_URL = TEST_DB;

const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const USER_ID = `usr_period_${suffix}`;

describe.skipIf(!TEST_DB)("financial period rules", () => {
  let db: import("@/lib/db").Db;
  let dbModule: typeof import("@/lib/db");
  let queries: typeof import("@/lib/services/queries");
  let dates: typeof import("@/lib/dates");
  let settingsService: typeof import("@/lib/services/settings");

  beforeAll(async () => {
    dbModule = await import("@/lib/db");
    queries = await import("@/lib/services/queries");
    dates = await import("@/lib/dates");
    settingsService = await import("@/lib/services/settings");
    db = dbModule.getDb();

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO users (id, email, password_hash, name, recovery_hash, is_demo, created_at, updated_at)
         VALUES (?, ?, 'x', 'Test Owner', NULL, 0, ?, ?)`
      )
      .run(USER_ID, `${USER_ID}@test.local`, now, now);
    await settingsService.getSettingsForUser(USER_ID);

    const today = dates.todayKey();
    const insertTxn = db.prepare(
      `INSERT INTO transactions (
        id, user_id, client_ref, customer_id, customer_name, customer_phone,
        occurred_at, day_key, month_key, npr_minor, rate, gross_inr_minor,
        customer_rate, commission_inr_minor, final_payable_minor, actual_paid_minor,
        payment_method, notes, status, receipt_no, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, NULL, 'Test Customer', '', ?, ?, ?, ?, '1.6', ?, '1.615', ?, ?, ?, 'Cash', '', ?, ?, 0, ?, ?)`
    );
    const seedTxn = async (
      id: string,
      status: string,
      nprMinor: number,
      grossMinor: number,
      commissionMinor: number,
      payableMinor: number
    ) => {
      const occurred = `${today}T06:00:00.000Z`;
      await insertTxn.run(
        id,
        USER_ID,
        `ref-${id}`,
        occurred,
        today,
        today.slice(0, 7),
        nprMinor,
        grossMinor,
        commissionMinor,
        payableMinor,
        payableMinor,
        status,
        `NX-${id}`,
        occurred,
        occurred
      );
    };
    await seedTxn("txn_completed", "completed", 10_000_000, 6_250_000, 125_000, 6_125_000);
    await seedTxn("txn_pending", "pending", 20_000_000, 12_500_000, 250_000, 12_250_000);
    await seedTxn("txn_cancelled", "cancelled", 30_000_000, 18_750_000, 375_000, 18_375_000);

    const insertExpense = db.prepare(
      `INSERT INTO expenses (id, user_id, category, amount_minor, currency, occurred_at, day_key, month_key, description, is_demo, created_at, updated_at)
       VALUES (?, ?, 'Rent', ?, ?, ?, ?, ?, 'test', 0, ?, ?)`
    );
    await insertExpense.run("exp_npr", USER_ID, 100_000, "NPR", now, today, today.slice(0, 7), now, now);
    await insertExpense.run("exp_inr", USER_ID, 50_000, "INR", now, today, today.slice(0, 7), now, now);
  });

  afterAll(async () => {
    await db.prepare("DELETE FROM transactions WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM expenses WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM cash_movements WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM audit_logs WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM business_settings WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM users WHERE id = ?").run(USER_ID);
    await dbModule.getPool().end();
  });

  it("counts only completed transactions in period totals", async () => {
    const today = dates.todayKey();
    const totals = await queries.getPeriodTotals(USER_ID, today, today);
    expect(totals.count).toBe(1);
    expect(totals.nprMinor).toBe(10_000_000);
    expect(totals.grossInrMinor).toBe(6_250_000);
    expect(totals.commissionInrMinor).toBe(125_000);
    expect(totals.paidInrMinor).toBe(6_125_000);
  });

  it("excludes pending and cancelled transactions from profit", async () => {
    const snapshot = await queries.getProfitSnapshot(USER_ID);
    expect(snapshot.currentMonth.commissionInrMinor).toBe(125_000);
    expect(snapshot.currentMonth.expenseInrMinor).toBe(62_500 + 50_000);
    expect(snapshot.currentMonth.netMinor).toBe(125_000 - (62_500 + 50_000));
  });

  it("merges daily series with zero-filled days", async () => {
    const today = dates.todayKey();
    const series = await queries.getDailySeries(USER_ID, dates.addDaysToKey(today, -2), today);
    expect(series).toHaveLength(3);
    expect(series[2].dayKey).toBe(today);
    expect(series[2].commissionInrMinor).toBe(125_000);
    expect(series[0].commissionInrMinor).toBe(0);
  });

  it("builds a twelve-month year view including expenses", async () => {
    const year = Number(dates.todayKey().slice(0, 4));
    const months = await queries.getYearMonths(USER_ID, year);
    expect(months).toHaveLength(12);
    const current = months[Number(dates.todayKey().slice(5, 7)) - 1];
    expect(current.commissionInrMinor).toBe(125_000);
    expect(current.expenseInrMinor).toBe(62_500 + 50_000);
    expect(current.netMinor).toBe(current.commissionInrMinor - current.expenseInrMinor);
  });
});
