import { getDb, newId, nowIso, type Db } from "@/lib/db";
import type { AuditLogRow } from "@/lib/types";

export async function logAudit(
  db: Db,
  userId: string,
  entityType: string,
  entityId: string,
  action: string,
  details: unknown = {}
): Promise<void> {
  let serialized = "{}";
  try {
    serialized = JSON.stringify(details);
  } catch {
    serialized = "{}";
  }
  if (serialized.length > 8000) serialized = `${serialized.slice(0, 8000)}…`;
  await db
    .prepare(
      `INSERT INTO audit_logs (id, user_id, entity_type, entity_id, action, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(newId("audit"), userId, entityType, entityId, action, serialized, nowIso());
}

export async function listAuditLogs(
  userId: string,
  limit = 60,
  filter: { entityType?: string; entityId?: string } = {}
): Promise<AuditLogRow[]> {
  const clauses = ["user_id = ?"];
  const params: (string | number)[] = [userId];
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
    .all<AuditLogRow>(...params, limit);
}
