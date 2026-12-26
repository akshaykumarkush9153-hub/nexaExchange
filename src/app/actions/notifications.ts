"use server";

import { actionFailure, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/services/auth";
import {
  clearReadNotifications,
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
  refreshSystemNotifications,
} from "@/lib/services/notifications";

export async function markNotificationReadAction(notificationId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await markNotificationRead(user.id, notificationId);
    return { ok: true, message: "Marked as read." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function markAllNotificationsReadAction(): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await markAllNotificationsRead(user.id);
    return { ok: true, message: "All notifications marked as read." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function deleteNotificationAction(notificationId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await deleteNotification(user.id, notificationId);
    return { ok: true, message: "Notification removed." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function clearReadNotificationsAction(): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await clearReadNotifications(user.id);
    return { ok: true, message: "Read notifications cleared." };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function refreshNotificationsAction(): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await refreshSystemNotifications(user.id);
    return { ok: true, message: "Notifications refreshed." };
  } catch (error) {
    return actionFailure(error);
  }
}
