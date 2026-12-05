import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { buildBackup, createSqliteBackup } from "@/lib/services/backup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ kind: string }> }) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const { kind } = await context.params;

  if (kind === "json") {
    const payload = buildBackup(user.id);
    return new NextResponse(JSON.stringify(payload, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="nexaexchange-backup-${new Date()
          .toISOString()
          .slice(0, 10)}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (kind === "db") {
    const { filePath, fileName, cleanup } = createSqliteBackup();
    const fs = await import("node:fs/promises");
    try {
      const file = await fs.readFile(filePath);
      return new NextResponse(new Uint8Array(file), {
        headers: {
          "Content-Type": "application/vnd.sqlite3",
          "Content-Disposition": `attachment; filename="${fileName}"`,
          "Cache-Control": "no-store",
        },
      });
    } finally {
      cleanup();
    }
  }

  return NextResponse.json({ error: "Unknown backup type" }, { status: 404 });
}
