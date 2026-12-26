import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.NEXA_TEST_DATABASE_URL;
if (TEST_DB) process.env.DATABASE_URL = TEST_DB;

const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const USER_ID = `usr_upgrade_${suffix}`;

describe.skipIf(!TEST_DB)("upgrade flows against postgres", () => {
  let dbModule: typeof import("@/lib/db");
  let db: import("@/lib/db").Db;
  let settingsService: typeof import("@/lib/services/settings");
  let transactions: typeof import("@/lib/services/transactions");
  let expenses: typeof import("@/lib/services/expenses");
  let closing: typeof import("@/lib/services/closing");
  let notifications: typeof import("@/lib/services/notifications");
  let cash: typeof import("@/lib/services/cash");
  let dates: typeof import("@/lib/dates");
  let settings: Awaited<ReturnType<typeof import("@/lib/services/settings").getSettingsForUser>>;
  let transactionId = "";

  beforeAll(async () => {
    dbModule = await import("@/lib/db");
    settingsService = await import("@/lib/services/settings");
    transactions = await import("@/lib/services/transactions");
    expenses = await import("@/lib/services/expenses");
    closing = await import("@/lib/services/closing");
    notifications = await import("@/lib/services/notifications");
    cash = await import("@/lib/services/cash");
    dates = await import("@/lib/dates");
    db = dbModule.getDb();

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO users (id, email, password_hash, name, recovery_hash, is_demo, created_at, updated_at)
         VALUES (?, ?, 'x', 'Upgrade Test', NULL, 0, ?, ?)`
      )
      .run(USER_ID, `${USER_ID}@test.local`, now, now);
    settings = await settingsService.getSettingsForUser(USER_ID);
  });

  afterAll(async () => {
    await db.prepare("DELETE FROM notifications WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM daily_closings WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM cash_accounts WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM transactions WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM expenses WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM cash_movements WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM audit_logs WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM business_settings WHERE user_id = ?").run(USER_ID);
    await db.prepare("DELETE FROM users WHERE id = ?").run(USER_ID);
    await dbModule.getPool().end();
  });

  it("saves a percentage-commission transaction with snapshots and cash movements", async () => {
    const created = await transactions.createTransaction(
      USER_ID,
      {
        clientRef: `e2e-upgrade-${suffix}`,
        customerId: null,
        customerName: "Percentage Customer",
        customerPhone: "",
        occurredAt: new Date().toISOString(),
        fromCurrency: "NPR",
        toCurrency: "INR",
        amountFrom: "100000",
        rate: "1.6",
        commissionMethod: "percentage",
        commissionPercent: "2",
        actualPaidAmount: null,
        paymentMethod: "Cash",
        notes: "mode B test",
        status: "completed",
      },
      settings
    );
    transactionId = created.id;
    expect(created.gross_inr_minor).toBe(6_250_000);
    expect(created.commission_inr_minor).toBe(125_000);
    expect(created.final_payable_minor).toBe(6_125_000);
    expect(created.commission_method).toBe("percentage");
    expect(created.commission_percent).toBe("2");
    expect(created.customer_rate).toBe("1.632653");

    const accounts = await cash.getCashAccounts(USER_ID);
    const npr = accounts.find((account) => account.currency === "NPR");
    const inr = accounts.find((account) => account.currency === "INR");
    expect(npr?.transactionIn).toBe(10_000_000);
    expect(inr?.transactionOut).toBe(6_125_000);
  });

  it("creates notifications with and without dedupe keys", async () => {
    await notifications.createNotification(USER_ID, {
      type: "custom_rate_change",
      severity: "info",
      title: "Rate changed",
      message: "USD custom rate updated.",
    });
    await notifications.createNotification(USER_ID, {
      type: "custom_rate_change",
      severity: "info",
      title: "Rate changed again",
      message: "Duplicate should be ignored.",
      dedupeKey: "dedupe-test-1",
    });
    await notifications.createNotification(USER_ID, {
      type: "custom_rate_change",
      severity: "info",
      title: "Rate changed again",
      message: "Duplicate should be ignored.",
      dedupeKey: "dedupe-test-1",
    });
    const rows = await notifications.listNotifications(USER_ID, 50);
    expect(rows.filter((row) => row.dedupe_key === "").length).toBe(1);
    expect(rows.filter((row) => row.dedupe_key === "dedupe-test-1").length).toBe(1);
  });

  it("records expense payment method", async () => {
    const created = await expenses.createExpense(USER_ID, {
      category: "Internet",
      amountMinor: 150_000,
      currency: "NPR",
      paymentMethod: "Bank Transfer",
      occurredAt: new Date().toISOString(),
      description: "Fiber bill",
    });
    expect(created.payment_method).toBe("Bank Transfer");
    const filtered = await expenses.listExpenses(USER_ID, { paymentMethod: "Bank Transfer" });
    expect(filtered.some((row) => row.id === created.id)).toBe(true);
  });

  it("sets opening balances for other currencies", async () => {
    await settingsService.setCashAccountOpening(USER_ID, "USD", 50_000);
    const accounts = await cash.getCashAccounts(USER_ID);
    const usd = accounts.find((account) => account.currency === "USD");
    expect(usd?.openingMinor).toBe(50_000);
    expect(usd?.currentBalance).toBe(50_000);
  });

  it("closes the business day, records the cash difference and amends it with an audit trail", async () => {
    await settingsService.updateFinancialSettings(USER_ID, {
      openingNprMinor: 0,
      openingInrMinor: 7_000_000,
      defaultPaymentMethod: "Cash",
    });
    const today = dates.todayKey();
    const snapshot = await closing.computeDaySnapshot(USER_ID, today);
    expect(snapshot.totals.count).toBe(1);
    expect(snapshot.totals.commissionInrMinor).toBe(125_000);
    expect(snapshot.expenseInrMinor).toBeGreaterThan(0);
    expect(snapshot.netProfitInrMinor).toBe(125_000 - snapshot.expenseInrMinor);

    const nprLine = snapshot.cash.find((line) => line.currency === "NPR");
    const inrLine = snapshot.cash.find((line) => line.currency === "INR");
    expect(nprLine?.transactionIn).toBe(10_000_000);
    expect(nprLine?.expectedClosingMinor).toBe(10_000_000);
    expect(inrLine?.transactionOut).toBe(6_125_000);
    expect(inrLine?.expectedClosingMinor).toBe(875_000);

    const created = await closing.closeBusinessDay(USER_ID, "Upgrade Test", {
      closeDate: today,
      actualNprMinor: (nprLine?.expectedClosingMinor ?? 0) - 500,
      actualInrMinor: inrLine?.expectedClosingMinor ?? 0,
      notes: "Evening count",
    });
    expect(created.status).toBe("closed");
    expect(created.difference_npr_minor).toBe(-500);
    expect(created.difference_inr_minor).toBe(0);

    await expect(
      closing.closeBusinessDay(USER_ID, "Upgrade Test", {
        closeDate: today,
        actualNprMinor: 0,
        actualInrMinor: 0,
        notes: "",
      })
    ).rejects.toThrow(/already closed/i);

    const rows = await closing.listDailyClosings(USER_ID, 10);
    expect(rows).toHaveLength(1);
    expect(rows[0].parsed.totals.count).toBe(1);

    const alerts = await notifications.listNotifications(USER_ID, 50);
    expect(alerts.some((row) => row.type === "cash_difference")).toBe(true);

    const amended = await closing.amendDailyClosing(USER_ID, "Upgrade Test", created.id, {
      actualNprMinor: (nprLine?.expectedClosingMinor ?? 0) - 100,
      actualInrMinor: inrLine?.expectedClosingMinor ?? 0,
      notes: "Recounted",
      reason: "Misplaced 400 NPR found",
    });
    expect(amended.status).toBe("amended");
    expect(amended.difference_npr_minor).toBe(-100);
    expect(amended.amend_reason).toBe("Misplaced 400 NPR found");
  });

  it("cleans the transaction and recalculates cash", async () => {
    await transactions.deleteTransaction(USER_ID, transactionId);
    const accounts = await cash.getCashAccounts(USER_ID);
    const npr = accounts.find((account) => account.currency === "NPR");
    expect(npr?.transactionIn).toBe(0);
  });
});
