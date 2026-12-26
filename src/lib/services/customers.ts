import { getDb, newId, nowIso, withTransaction } from "@/lib/db";
import type { CustomerRow, TransactionRow } from "@/lib/types";
import { ServiceError } from "./errors";
import { logAudit } from "./audit";

export interface CustomerWithStats extends CustomerRow {
  tx_count: number;
  npr_total: number;
  inr_paid_total: number;
  commission_total: number;
  last_txn_at: string | null;
}

export interface CustomerInput {
  name: string;
  phone: string;
  address?: string;
  notes: string;
}

export async function listCustomers(userId: string, search = ""): Promise<CustomerWithStats[]> {
  const db = getDb();
  const term = search.trim();
  const like = `%${term}%`;
  return db
    .prepare(
      `SELECT c.*,
        COUNT(t.id) AS tx_count,
        COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.npr_minor ELSE 0 END), 0) AS npr_total,
        COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.actual_paid_minor ELSE 0 END), 0) AS inr_paid_total,
        COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.commission_inr_minor ELSE 0 END), 0) AS commission_total,
        MAX(t.occurred_at) AS last_txn_at
       FROM customers c
       LEFT JOIN transactions t ON t.customer_id = c.id AND t.user_id = c.user_id
       WHERE c.user_id = ? ${term ? "AND (c.name ILIKE ? OR c.phone ILIKE ?)" : ""}
       GROUP BY c.id
       ORDER BY LOWER(c.name) ASC`
    )
    .all<CustomerWithStats>(...(term ? [userId, like, like] : [userId]));
}

export async function getCustomer(
  userId: string,
  customerId: string
): Promise<CustomerRow | undefined> {
  return getDb()
    .prepare("SELECT * FROM customers WHERE id = ? AND user_id = ?")
    .get<CustomerRow>(customerId, userId);
}

export async function getCustomerStats(
  userId: string,
  customerId: string
): Promise<CustomerWithStats | undefined> {
  const db = getDb();
  return db
    .prepare(
      `SELECT c.*,
        COUNT(t.id) AS tx_count,
        COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.npr_minor ELSE 0 END), 0) AS npr_total,
        COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.actual_paid_minor ELSE 0 END), 0) AS inr_paid_total,
        COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.commission_inr_minor ELSE 0 END), 0) AS commission_total,
        MAX(t.occurred_at) AS last_txn_at
       FROM customers c
       LEFT JOIN transactions t ON t.customer_id = c.id AND t.user_id = c.user_id
       WHERE c.id = ? AND c.user_id = ?
       GROUP BY c.id`
    )
    .get<CustomerWithStats>(customerId, userId);
}

export async function getCustomerTransactions(
  userId: string,
  customerId: string
): Promise<TransactionRow[]> {
  return getDb()
    .prepare(
      `SELECT * FROM transactions
       WHERE user_id = ? AND customer_id = ?
       ORDER BY occurred_at DESC`
    )
    .all<TransactionRow>(userId, customerId);
}

export async function listCustomerOptions(
  userId: string
): Promise<Pick<CustomerRow, "id" | "name" | "phone">[]> {
  const rows = await getDb()
    .prepare("SELECT id, name, phone FROM customers WHERE user_id = ? ORDER BY LOWER(name) ASC")
    .all<Pick<CustomerRow, "id" | "name" | "phone">>(userId);
  return rows.map((row) => ({ id: row.id, name: row.name, phone: row.phone }));
}

export async function createCustomer(userId: string, input: CustomerInput): Promise<CustomerRow> {
  const name = input.name.trim();
  if (name.length < 2) throw new ServiceError("Enter the customer name.");
  if (name.length > 120) throw new ServiceError("Customer name is too long.");
  const phone = input.phone.trim();
  const address = (input.address ?? "").trim();
  const notes = input.notes.trim();
  const id = newId("cus");
  const now = nowIso();

  await withTransaction(async (db) => {
    const duplicate = await db
      .prepare("SELECT id FROM customers WHERE user_id = ? AND LOWER(name) = LOWER(?) AND phone = ?")
      .get<{ id: string }>(userId, name, phone);
    if (duplicate) throw new ServiceError("A customer with this name and phone already exists.");
    await db
      .prepare(
        `INSERT INTO customers (id, user_id, name, phone, address, notes, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(id, userId, name, phone, address, notes, now, now);
    await logAudit(db, userId, "customer", id, "created", { name, phone, address });
  });
  return (await getCustomer(userId, id)) as CustomerRow;
}

export async function updateCustomer(
  userId: string,
  customerId: string,
  input: CustomerInput
): Promise<void> {
  const name = input.name.trim();
  if (name.length < 2) throw new ServiceError("Enter the customer name.");
  const address = (input.address ?? "").trim();
  await withTransaction(async (db) => {
    const existing = await db
      .prepare("SELECT * FROM customers WHERE id = ? AND user_id = ?")
      .get<CustomerRow>(customerId, userId);
    if (!existing) throw new ServiceError("Customer not found.");
    await db
      .prepare(
        `UPDATE customers SET name = ?, phone = ?, address = ?, notes = ?, updated_at = ? WHERE id = ? AND user_id = ?`
      )
      .run(name, input.phone.trim(), address, input.notes.trim(), nowIso(), customerId, userId);
    await logAudit(db, userId, "customer", customerId, "updated", {
      before: { name: existing.name, phone: existing.phone, address: existing.address ?? "" },
      after: { name, phone: input.phone.trim(), address },
    });
  });
}

export async function deleteCustomer(userId: string, customerId: string): Promise<void> {
  await withTransaction(async (db) => {
    const existing = await db
      .prepare("SELECT * FROM customers WHERE id = ? AND user_id = ?")
      .get<CustomerRow>(customerId, userId);
    if (!existing) throw new ServiceError("Customer not found.");
    await db.prepare("DELETE FROM customers WHERE id = ? AND user_id = ?").run(customerId, userId);
    await logAudit(db, userId, "customer", customerId, "deleted", {
      name: existing.name,
      phone: existing.phone,
      note: "Transaction history is preserved with the customer snapshot.",
    });
  });
}
