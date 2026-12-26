import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { getDb, nowIso } from "@/lib/db";
import { buildBackup } from "@/lib/services/backup";
import { createNotification } from "@/lib/services/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ kind: string }> }) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const { kind } = await context.params;

  if (kind === "json") {
    try {
      const payload = await buildBackup(user.id);
      await getDb()
        .prepare(
          `INSERT INTO audit_logs (id, user_id, entity_type, entity_id, action, details, created_at)
           VALUES (?, ?, 'system', 'backup', 'backup_exported', '{}', ?)`
        )
        .run(`audit_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, user.id, nowIso());
      return new NextResponse(JSON.stringify(payload, null, 2), {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="nexaexchange-backup-${new Date()
            .toISOString()
            .slice(0, 10)}.json"`,
          "Cache-Control": "no-store",
        },
      });
    } catch (error) {
      await createNotification(user.id, {
        type: "failed_backup",
        severity: "danger",
        title: "Backup download failed",
        message: "The backup file could not be generated. Check the database connection and try again from Settings → Data.",
        link: "/settings",
        dedupeKey: `backup-failed:${new Date().toISOString().slice(0, 10)}`,
      }).catch(() => {});
      console.error("Backup export failed", error);
      return NextResponse.json({ error: "Backup could not be generated." }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Unknown backup type" }, { status: 404 });
}
