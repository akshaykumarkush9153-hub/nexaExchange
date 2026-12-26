import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { getCurrentUser } from "@/lib/session";
import { countUnreadNotifications } from "@/lib/services/notifications";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const unreadCount = await countUnreadNotifications(user.id).catch(() => 0);

  return (
    <ToastProvider>
      <AppShell user={user} unreadCount={unreadCount}>
        {children}
      </AppShell>
    </ToastProvider>
  );
}
