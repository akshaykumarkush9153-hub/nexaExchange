"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  CalendarCheck,
  Check,
  CheckCheck,
  Clock3,
  CreditCard,
  DatabaseBackup,
  Globe2,
  Info,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import {
  clearReadNotificationsAction,
  deleteNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  refreshNotificationsAction,
} from "@/app/actions/notifications";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { NotificationRow } from "@/lib/types";

const ICONS: Record<string, ReactNode> = {
  rate_change: <TrendingUp size={16} />,
  stale_rates: <Globe2 size={16} />,
  custom_rate_change: <SlidersHorizontal size={16} />,
  cash_difference: <Wallet size={16} />,
  pending_transactions: <Clock3 size={16} />,
  incomplete_closing: <CalendarCheck size={16} />,
  failed_backup: <DatabaseBackup size={16} />,
  incomplete_payment: <CreditCard size={16} />,
};

const TYPE_LABELS: Record<string, string> = {
  rate_change: "Rate change",
  stale_rates: "Stale rates",
  custom_rate_change: "Custom rate",
  cash_difference: "Cash difference",
  pending_transactions: "Pending exchange",
  incomplete_closing: "Incomplete closing",
  failed_backup: "Backup",
  incomplete_payment: "Incomplete payment",
};

function toneClasses(severity: string): { border: string; iconBg: string; badge: "sky" | "amber" | "rose" | "brand" | "neutral" } {
  if (severity === "danger") return { border: "border-rose-200 bg-rose-50/40", iconBg: "bg-rose-100 text-rose-700", badge: "rose" };
  if (severity === "warning") return { border: "border-amber-200 bg-amber-50/40", iconBg: "bg-amber-100 text-amber-700", badge: "amber" };
  if (severity === "success") return { border: "border-[#c9ecdc] bg-brand-mist/30", iconBg: "bg-brand-mist text-brand-dark", badge: "brand" };
  return { border: "border-line bg-white", iconBg: "bg-sky-50 text-sky-700", badge: "sky" };
}

export function NotificationsList({ rows }: { rows: NotificationRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<string | null>(null);
  const unread = rows.filter((row) => !row.read_at).length;

  const run = async (id: string, action: () => Promise<{ ok: boolean; error?: string; message?: string }>) => {
    setBusyId(id);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error("Action failed", result.error);
        return;
      }
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  const runBulk = async (key: string, action: () => Promise<{ ok: boolean; error?: string; message?: string }>) => {
    setBulkBusy(key);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error("Action failed", result.error);
        return;
      }
      toast.success(result.message ?? "Done");
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setBulkBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-2 p-3.5">
        <p className="text-xs font-semibold text-ink-soft">
          {unread > 0 ? (
            <>
              <span className="nums font-extrabold text-ink">{unread}</span> unread notification
              {unread === 1 ? "" : "s"}
            </>
          ) : (
            "You're all caught up."
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            loading={bulkBusy === "refresh"}
            onClick={() => runBulk("refresh", refreshNotificationsAction)}
          >
            <RefreshCw size={14} /> Refresh alerts
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={unread === 0}
            loading={bulkBusy === "mark-all"}
            onClick={() => runBulk("mark-all", markAllNotificationsReadAction)}
          >
            <CheckCheck size={14} /> Mark all read
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={rows.length === unread}
            loading={bulkBusy === "clear-read"}
            onClick={() => runBulk("clear-read", clearReadNotificationsAction)}
          >
            <Trash2 size={14} /> Clear read
          </Button>
        </div>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Bell size={19} />}
            title="No notifications yet"
            description="Alerts about custom rates, cash differences, pending exchanges, incomplete daily closings and backups will appear here. They are tuned to stay helpful, never noisy."
          />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {rows.map((row) => {
            const tone = toneClasses(row.severity);
            const unreadRow = !row.read_at;
            const busy = busyId === row.id;
            return (
              <Card
                key={row.id}
                className={cn(
                  "flex flex-col gap-3 p-3.5 sm:flex-row sm:items-start",
                  tone.border,
                  unreadRow && "shadow-[inset_3px_0_0_0_#047857]"
                )}
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                    tone.iconBg
                  )}
                >
                  {ICONS[row.type] ?? <Info size={16} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={cn("text-sm text-ink", unreadRow ? "font-extrabold" : "font-semibold")}>
                      {row.title}
                    </p>
                    <Badge tone={tone.badge}>{TYPE_LABELS[row.type] ?? row.type.replaceAll("_", " ")}</Badge>
                    {unreadRow ? <Badge tone="brand">New</Badge> : null}
                  </div>
                  {row.message ? (
                    <p className="mt-1 text-xs leading-relaxed text-ink-soft">{row.message}</p>
                  ) : null}
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.66rem] text-ink-mute">
                    <span>{formatDateTime(row.created_at)}</span>
                    {row.link ? (
                      <Link
                        href={row.link}
                        onClick={() => {
                          if (unreadRow) void markNotificationReadAction(row.id).catch(() => undefined);
                        }}
                        className="inline-flex items-center gap-1 font-bold text-brand-dark hover:underline"
                      >
                        Open <AlertTriangle size={10} className="hidden" />
                      </Link>
                    ) : null}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
                  {unreadRow ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => run(row.id, () => markNotificationReadAction(row.id))}
                    >
                      <Check size={14} /> Mark read
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    aria-label="Delete notification"
                    onClick={() => run(row.id, () => deleteNotificationAction(row.id))}
                  >
                    <X size={14} />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
