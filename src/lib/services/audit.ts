import type { DatabaseSync } from "node:sqlite";
import { getDb, newId, nowIso } from "@/lib/db";
import type { AuditLogRow } from "@/lib/types";

export function logAudit(
  db: DatabaseSync,
  userId: string,
  entityType: string,
  entityId: string,
  action: string,
  details: unknown = {}
): void {
  let serialized = "{}";
  try {
    serialized = JSON.stringify(details);
  } catch {
    serialized = "{}";
  }
  if (serialized.length > 8000) serialized = `${serialized.slice(0, 8000)}…`;
  db.prepare(
    `INSERT INTO audit_logs (id, user_id, entity_type, entity_id, action, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(newId("audit"), userId, entityType, entityId, action, serialized, nowIso());
}

export function listAuditLogs(
  userId: string,
  limit = 60,
  filter: { entityType?: string; entityId?: string } = {}
): AuditLogRow[] {
  const clauses = ["user_id = ?"];
  const params: string[] = [userId];
  if (filter.entityType) {
    clauses.push("entity_type = ?");
    params.push(filter.entityType);
  }
  if (filter.entityId) {
    clauses.push("entity_id = ?");
    params.push(filter.entityId);
  }
  return getDb()
    .prepare(
      `SELECT * FROM audit_logs WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT ?`
    )
    .all(...params, limit) as unknown as AuditLogRow[];
}
