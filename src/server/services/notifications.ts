import { DomainError } from "@/domain/errors";
import { notificationPath, type NotificationParams } from "@/domain/notifications";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";

/** Marks a notification as read and returns the page it is about. */
export async function openNotification(viewer: Viewer, id: string) {
  const notification = await db.notification.findFirst({ where: { id, recipientId: viewer.id } });
  if (!notification) throw new DomainError("NOT_FOUND");
  if (!notification.readAt) await db.notification.update({ where: { id }, data: { readAt: new Date() } });
  return notificationPath(notification.messageKey, notification.resourceId, (notification.parameters ?? {}) as NotificationParams);
}

export async function markAllRead(viewer: Viewer) {
  await db.notification.updateMany({ where: { recipientId: viewer.id, readAt: null }, data: { readAt: new Date() } });
}
