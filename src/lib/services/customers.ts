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
  notes: string;
}

export function listCustomers(userId: string, search = ""): CustomerWithStats[] {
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
       WHERE c.user_id = ? ${term ? "AND (c.name LIKE ? OR c.phone LIKE ?)" : ""}
       GROUP BY c.id
       ORDER BY c.name COLLATE NOCASE ASC`
    )
    .all(...(term ? [userId, like, like] : [userId])) as unknown as CustomerWithStats[];
}

export function getCustomer(userId: string, customerId: string): CustomerRow | undefined {
  return getDb()
    .prepare("SELECT * FROM customers WHERE id = ? AND user_id = ?")
    .get(customerId, userId) as CustomerRow | undefined;
}

export function getCustomerStats(userId: string, customerId: string): CustomerWithStats | undefined {
  const db = getDb();
  const row = db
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
    .get(customerId, userId) as CustomerWithStats | undefined;
  return row;
}

export function getCustomerTransactions(userId: string, customerId: string): TransactionRow[] {
  return getDb()
    .prepare(
      `SELECT * FROM transactions
       WHERE user_id = ? AND customer_id = ?
       ORDER BY occurred_at DESC`
    )
    .all(userId, customerId) as unknown as TransactionRow[];
}

export function listCustomerOptions(userId: string): Pick<CustomerRow, "id" | "name" | "phone">[] {
  const rows = getDb()
    .prepare("SELECT id, name, phone FROM customers WHERE user_id = ? ORDER BY name COLLATE NOCASE ASC")
    .all(userId) as unknown as Pick<CustomerRow, "id" | "name" | "phone">[];
  return rows.map((row) => ({ id: row.id, name: row.name, phone: row.phone }));
}

export function createCustomer(userId: string, input: CustomerInput): CustomerRow {
  const name = input.name.trim();
  if (name.length < 2) throw new ServiceError("Enter the customer name.");
  if (name.length > 120) throw new ServiceError("Customer name is too long.");
  const phone = input.phone.trim();
  const notes = input.notes.trim();
  const id = newId("cus");
  const now = nowIso();

  withTransaction((db) => {
    const duplicate = db
      .prepare("SELECT id FROM customers WHERE user_id = ? AND name = ? COLLATE NOCASE AND phone = ?")
      .get(userId, name, phone) as { id: string } | undefined;
    if (duplicate) throw new ServiceError("A customer with this name and phone already exists.");
    db.prepare(
      `INSERT INTO customers (id, user_id, name, phone, notes, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(id, userId, name, phone, notes, now, now);
    logAudit(db, userId, "customer", id, "created", { name, phone });
  });
  return getCustomer(userId, id) as CustomerRow;
}

export function updateCustomer(userId: string, customerId: string, input: CustomerInput): void {
  const name = input.name.trim();
  if (name.length < 2) throw new ServiceError("Enter the customer name.");
  withTransaction((db) => {
    const existing = db
      .prepare("SELECT * FROM customers WHERE id = ? AND user_id = ?")
      .get(customerId, userId) as CustomerRow | undefined;
    if (!existing) throw new ServiceError("Customer not found.");
    db.prepare(
      `UPDATE customers SET name = ?, phone = ?, notes = ?, updated_at = ? WHERE id = ? AND user_id = ?`
    ).run(name, input.phone.trim(), input.notes.trim(), nowIso(), customerId, userId);
    logAudit(db, userId, "customer", customerId, "updated", {
      before: { name: existing.name, phone: existing.phone },
      after: { name, phone: input.phone.trim() },
    });
  });
}

export function deleteCustomer(userId: string, customerId: string): void {
  withTransaction((db) => {
    const existing = db
      .prepare("SELECT * FROM customers WHERE id = ? AND user_id = ?")
      .get(customerId, userId) as CustomerRow | undefined;
    if (!existing) throw new ServiceError("Customer not found.");
    db.prepare("DELETE FROM customers WHERE id = ? AND user_id = ?").run(customerId, userId);
    logAudit(db, userId, "customer", customerId, "deleted", {
      name: existing.name,
      phone: existing.phone,
      note: "Transaction history is preserved with the customer snapshot.",
    });
  });
}
