import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.NEXA_TEST_DATABASE_URL;
if (TEST_DB) process.env.DATABASE_URL = TEST_DB;

const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const OWNER_A = `usr_txnid_a_${suffix}`;
const OWNER_B = `usr_txnid_b_${suffix}`;

describe.skipIf(!TEST_DB)("same-day transactions for multiple owners", () => {
  let db: import("@/lib/db").Db;
  let dbModule: typeof import("@/lib/db");
  let transactions: typeof import("@/lib/services/transactions");
  let settingsService: typeof import("@/lib/services/settings");

  beforeAll(async () => {
    dbModule = await import("@/lib/db");
    transactions = await import("@/lib/services/transactions");
    settingsService = await import("@/lib/services/settings");
    db = dbModule.getDb();

    const now = new Date().toISOString();
    const insertUser = db.prepare(
      `INSERT INTO users (id, email, password_hash, name, recovery_hash, is_demo, created_at, updated_at)
       VALUES (?, ?, 'x', ?, NULL, 0, ?, ?)`
    );
    await insertUser.run(OWNER_A, `${OWNER_A}@test.local`, "Owner A", now, now);
    await insertUser.run(OWNER_B, `${OWNER_B}@test.local`, "Owner B", now, now);
    await settingsService.getSettingsForUser(OWNER_A);
    await settingsService.getSettingsForUser(OWNER_B);
  });

  afterAll(async () => {
    for (const owner of [OWNER_A, OWNER_B]) {
      await db.prepare("DELETE FROM transactions WHERE user_id = ?").run(owner);
      await db.prepare("DELETE FROM cash_movements WHERE user_id = ?").run(owner);
      await db.prepare("DELETE FROM audit_logs WHERE user_id = ?").run(owner);
      await db.prepare("DELETE FROM business_settings WHERE user_id = ?").run(owner);
      await db.prepare("DELETE FROM users WHERE id = ?").run(owner);
    }
    await dbModule.getPool().end();
  });

  const baseInput = (clientRef: string) => ({
    clientRef,
    customerId: null,
    customerName: "Walk-in",
    customerPhone: "",
    occurredAt: new Date().toISOString(),
    amountFrom: "1000",
    rate: "1.6",
    customerRate: "1.615",
    actualPaidAmount: null,
    paymentMethod: "Cash",
    notes: "",
    status: "completed" as const,
  });

  it("assigns globally unique ids while receipt numbers stay per owner", async () => {
    const a = await transactions.createTransaction(
      OWNER_A,
      baseInput("client-ref-a"),
      await settingsService.getSettingsForUser(OWNER_A)
    );
    const b = await transactions.createTransaction(
      OWNER_B,
      baseInput("client-ref-b"),
      await settingsService.getSettingsForUser(OWNER_B)
    );
    expect(a.id).toMatch(/^TXN-\d{8}-\d{4}$/);
    expect(b.id).toMatch(/^TXN-\d{8}-\d{4}$/);
    expect(a.id).not.toBe(b.id);
    expect(a.receipt_no).toBe(b.receipt_no);
  });
});
