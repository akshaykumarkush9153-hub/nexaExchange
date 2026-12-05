import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DB_FILE = path.join(os.tmpdir(), `nexa-txnids-${process.pid}-${Date.now()}.db`);
process.env.NEXA_DB_PATH = DB_FILE;

let db: import("node:sqlite").DatabaseSync;
let transactions: typeof import("@/lib/services/transactions");
let settingsService: typeof import("@/lib/services/settings");

const OWNER_A = "usr_id_owner_a";
const OWNER_B = "usr_id_owner_b";

beforeAll(async () => {
  const dbModule = await import("@/lib/db");
  transactions = await import("@/lib/services/transactions");
  settingsService = await import("@/lib/services/settings");
  db = dbModule.getDb();

  const now = new Date().toISOString();
  const insertUser = db.prepare(
    `INSERT INTO users (id, email, password_hash, name, recovery_hash, is_demo, created_at, updated_at)
     VALUES (?, ?, 'x', ?, NULL, 0, ?, ?)`
  );
  insertUser.run(OWNER_A, "owner-a@test.local", "Owner A", now, now);
  insertUser.run(OWNER_B, "owner-b@test.local", "Owner B", now, now);
  settingsService.getSettingsForUser(OWNER_A);
  settingsService.getSettingsForUser(OWNER_B);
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

const baseInput = (clientRef: string) => ({
  clientRef,
  customerId: null,
  customerName: "Walk-in",
  customerPhone: "",
  occurredAt: new Date().toISOString(),
  nprAmount: "1000",
  rate: "1.6",
  customerRate: "1.615",
  actualPaidAmount: null,
  paymentMethod: "Cash",
  notes: "",
  status: "completed" as const,
});

describe("same-day transactions for multiple owners", () => {
  it("assigns globally unique ids while receipt numbers stay per owner", () => {
    const a = transactions.createTransaction(
      OWNER_A,
      baseInput("client-ref-a"),
      settingsService.getSettingsForUser(OWNER_A)
    );
    const b = transactions.createTransaction(
      OWNER_B,
      baseInput("client-ref-b"),
      settingsService.getSettingsForUser(OWNER_B)
    );
    expect(a.id).toMatch(/^TXN-\d{8}-\d{4}$/);
    expect(b.id).toMatch(/^TXN-\d{8}-\d{4}$/);
    expect(a.id).not.toBe(b.id);
    // receipt numbers are unique per owner only, so both owners start at 0001
    expect(a.receipt_no).toBe(b.receipt_no);
  });
});
