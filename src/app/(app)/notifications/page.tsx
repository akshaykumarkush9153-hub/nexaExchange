import type { Metadata } from "next";
import Link from "next/link";
import { Settings2 } from "lucide-react";
import { Button, PageHeader } from "@/components/ui/primitives";
import { NotificationsList } from "@/components/notifications/notifications-list";
import { requireUser } from "@/lib/services/auth";
import { listNotifications, refreshSystemNotifications } from "@/lib/services/notifications";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const user = await requireUser();
  await refreshSystemNotifications(user.id).catch(() => undefined);
  const rows = await listNotifications(user.id, 100);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Notifications"
        title="Alerts & reminders"
        description="Rate changes, cash differences, pending exchanges, incomplete closings and backup reminders — all in one place."
        actions={
          <Link href="/settings">
            <Button variant="outline" size="sm">
              <Settings2 size={14} /> Preferences
            </Button>
          </Link>
        }
      />
      <NotificationsList rows={rows} />
    </div>
  );
}
