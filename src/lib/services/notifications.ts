import { getDb, newId, nowIso } from "@/lib/db";
import { addDaysToKey, isoWeekKey, todayKey } from "@/lib/dates";
import type { NotificationRow } from "@/lib/types";
import { ServiceError } from "./errors";

export interface NotificationPreferences {
  rateChanges: boolean;
  staleRates: boolean;
  cashDifferences: boolean;
  pendingTransactions: boolean;
  incompleteClosing: boolean;
  failedBackups: boolean;
  incompletePayments: boolean;
  customRateChanges: boolean;
}

function parsePrefs(raw: string | null | undefined): NotificationPreferences {
  const defaults: NotificationPreferences = {
    rateChanges: true,
    staleRates: true,
    cashDifferences: true,
    pendingTransactions: true,
    incompleteClosing: true,
    failedBackups: true,
    incompletePayments: true,
    customRateChanges: true,
  };
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      rateChanges: parsed.rateChanges !== false,
      staleRates: parsed.staleRates !== false,
      cashDifferences: parsed.cashDifferences !== false,
      pendingTransactions: parsed.pendingTransactions !== false,
      incompleteClosing: parsed.incompleteClosing !== false,
      failedBackups: parsed.failedBackups !== false,
      incompletePayments: parsed.incompletePayments !== false,
      customRateChanges: parsed.customRateChanges !== false,
    };
  } catch {
    return defaults;
  }
}

export type NotificationSeverity = "info" | "warning" | "danger" | "success";

export interface NotificationInput {
  type: string;
  severity?: NotificationSeverity;
  title: string;
  message?: string;
  link?: string;
  dedupeKey?: string;
  entityType?: string;
  entityId?: string;
}

const PREF_BY_TYPE: Record<string, keyof NotificationPreferences> = {
  rate_change: "rateChanges",
  stale_rates: "staleRates",
  custom_rate_change: "customRateChanges",
  cash_difference: "cashDifferences",
  pending_transactions: "pendingTransactions",
  incomplete_closing: "incompleteClosing",
  failed_backup: "failedBackups",
  incomplete_payment: "incompletePayments",
};

export async function createNotification(
  userId: string,
  input: NotificationInput
): Promise<void> {
  const db = getDb();
  const prefKey = PREF_BY_TYPE[input.type];
  if (prefKey) {
    try {
      const row = await db
        .prepare("SELECT notification_preferences FROM business_settings WHERE user_id = ?")
        .get<{ notification_preferences: string | null }>(userId);
      if (row && !parsePrefs(row.notification_preferences)[prefKey]) return;
    } catch {
      // If settings cannot be read, fall through and still record critical alerts.
    }
  }
  const params = [
    newId("ntf"),
    userId,
    input.type,
    input.severity ?? "info",
    input.title.slice(0, 160),
    (input.message ?? "").slice(0, 600),
    (input.link ?? "").slice(0, 200),
    (input.dedupeKey ?? "").slice(0, 200),
    input.entityType ?? "",
    input.entityId ?? "",
    nowIso(),
  ];
  if (input.dedupeKey) {
    await db
      .prepare(
        `INSERT INTO notifications (
          id, user_id, type, severity, title, message, link, dedupe_key,
          entity_type, entity_id, read_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key <> '' DO NOTHING`
      )
      .run(...params);
  } else {
    await db
      .prepare(
        `INSERT INTO notifications (
          id, user_id, type, severity, title, message, link, dedupe_key,
          entity_type, entity_id, read_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, NULL, ?)`
      )
      .run(...params.slice(0, 7), ...params.slice(8));
  }
}

export async function listNotifications(userId: string, limit = 50): Promise<NotificationRow[]> {
  return getDb()
    .prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?")
    .all<NotificationRow>(userId, limit);
}

export async function countUnreadNotifications(userId: string): Promise<number> {
  const row = await getDb()
    .prepare("SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL")
    .get<{ count: number }>(userId);
  return row?.count ?? 0;
}

export async function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  await getDb()
    .prepare("UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?")
    .run(nowIso(), notificationId, userId);
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  await getDb()
    .prepare("UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE user_id = ? AND read_at IS NULL")
    .run(nowIso(), userId);
}

export async function deleteNotification(userId: string, notificationId: string): Promise<void> {
  const result = await getDb()
    .prepare("DELETE FROM notifications WHERE id = ? AND user_id = ?")
    .run(notificationId, userId);
  if (result.changes === 0) throw new ServiceError("Notification not found.");
}

export async function clearReadNotifications(userId: string): Promise<void> {
  await getDb()
    .prepare("DELETE FROM notifications WHERE user_id = ? AND read_at IS NOT NULL")
    .run(userId);
}

/**
 * Derives reminder-style notifications from current data (stale rates, pending
 * transactions, incomplete closing, backup reminder). Each alert is de-duplicated
 * so it appears at most once per day / week and never floods the inbox.
 */
export async function refreshSystemNotifications(userId: string): Promise<void> {
  const db = getDb();
  const today = todayKey();
  const yesterday = addDaysToKey(today, -1);

  const [settings, marketRow, pendingAgg, closingYesterday, closingToday, lastBackup] = await Promise.all([
    db
      .prepare("SELECT notification_preferences FROM business_settings WHERE user_id = ?")
      .get<{ notification_preferences: string | null }>(userId),
    db
      .prepare("SELECT MAX(fetched_at) AS fetched_at, COUNT(*) AS count FROM market_exchange_rates")
      .get<{ fetched_at: string | null; count: number }>(),
    db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS "pendingCount",
           COALESCE(SUM(CASE WHEN status = 'partially_paid' THEN 1 ELSE 0 END), 0) AS "partialCount",
           COALESCE(SUM(CASE WHEN status IN ('pending', 'partially_paid') THEN final_payable_minor ELSE 0 END), 0) AS "payableInr"
         FROM transactions WHERE user_id = ?`
      )
      .get<{ pendingCount: number; partialCount: number; payableInr: number }>(userId),
    db
      .prepare("SELECT id FROM daily_closings WHERE user_id = ? AND close_date = ?")
      .get<{ id: string }>(userId, yesterday),
    db
      .prepare("SELECT id FROM daily_closings WHERE user_id = ? AND close_date = ?")
      .get<{ id: string }>(userId, today),
    db
      .prepare(
        `SELECT MAX(created_at) AS last_at FROM audit_logs
         WHERE user_id = ? AND entity_type = 'system' AND action = 'backup_exported'`
      )
      .get<{ last_at: string | null }>(userId),
  ]);

  const prefs = parsePrefs(settings?.notification_preferences);
  const fetchedAt = marketRow?.fetched_at ? new Date(marketRow.fetched_at).getTime() : 0;
  const stale = !marketRow?.count || !fetchedAt || Date.now() - fetchedAt > 12 * 3600_000;
  if (prefs.staleRates && stale) {
    await createNotification(userId, {
      type: "stale_rates",
      severity: "warning",
      title: "Reference exchange rates are stale",
      message: "Live market rates have not refreshed in the last 12 hours. Refresh rates before quoting new exchanges.",
      link: "/rates",
      dedupeKey: `stale-rates:${today}`,
    });
  }

  if (prefs.pendingTransactions && (pendingAgg?.pendingCount ?? 0) > 0) {
    await createNotification(userId, {
      type: "pending_transactions",
      severity: "warning",
      title: `${pendingAgg?.pendingCount} pending exchange${pendingAgg?.pendingCount === 1 ? "" : "s"}`,
      message: "Pending exchanges are excluded from profit and cash totals until they are completed.",
      link: "/transactions?status=pending",
      dedupeKey: `pending-txns:${today}:${pendingAgg?.pendingCount}`,
    });
  }

  if (prefs.incompletePayments && (pendingAgg?.partialCount ?? 0) > 0) {
    await createNotification(userId, {
      type: "incomplete_payment",
      severity: "warning",
      title: `${pendingAgg?.partialCount} partially paid exchange${pendingAgg?.partialCount === 1 ? "" : "s"}`,
      message: "Some exchanges are only partially paid. Collect the balance and mark them completed.",
      link: "/transactions?status=partially_paid",
      dedupeKey: `partial-pay:${today}:${pendingAgg?.partialCount}`,
    });
  }

  if (prefs.incompleteClosing && !closingYesterday) {
    const yesterdayActivity = await db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM transactions WHERE user_id = ? AND status = 'completed' AND day_key = ?) AS tx,
           (SELECT COUNT(*) FROM expenses WHERE user_id = ? AND day_key = ?) AS exp`
      )
      .get<{ tx: number; exp: number }>(userId, yesterday, userId, yesterday);
    if ((yesterdayActivity?.tx ?? 0) > 0 || (yesterdayActivity?.exp ?? 0) > 0) {
      await createNotification(userId, {
        type: "incomplete_closing",
        severity: "warning",
        title: "Yesterday's business day is not closed",
        message: `No daily closing was recorded for ${yesterday}. Close the day to lock in cash reconciliation and profit.`,
        link: `/closing?date=${yesterday}`,
        dedupeKey: `closing-missing:${yesterday}`,
      });
    }
  }

  if (prefs.failedBackups && !closingToday) {
    const lifetimeTx = await db
      .prepare("SELECT COUNT(*) AS count FROM transactions WHERE user_id = ?")
      .get<{ count: number }>(userId);
    const lastBackupAt = lastBackup?.last_at ? new Date(lastBackup.last_at).getTime() : 0;
    const week = isoWeekKey(today);
    if ((lifetimeTx?.count ?? 0) > 0 && (!lastBackupAt || Date.now() - lastBackupAt > 7 * 86400_000)) {
      await createNotification(userId, {
        type: "failed_backup",
        severity: "info",
        title: "Backup reminder",
        message: "It has been more than 7 days since your last data backup. Download a backup from Settings → Data.",
        link: "/settings",
        dedupeKey: `backup-reminder:${week}`,
      });
    }
  }

  // Keep the inbox bounded: retain the most recent 200 notifications per user.
  await db
    .prepare(
      `DELETE FROM notifications WHERE user_id = ? AND id NOT IN (
         SELECT id FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 200
       )`
    )
    .run(userId, userId);
}
