import type { NotificationParams } from "@/domain/notifications";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";

export async function unreadCount(viewer: Viewer) {
  return db.notification.count({ where: { recipientId: viewer.id, readAt: null } });
}

export async function latestNotifications(viewer: Viewer, take = 50) {
  const rows = await db.notification.findMany({
    where: { recipientId: viewer.id },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, messageKey: true, parameters: true, createdAt: true, readAt: true },
  });
  return rows.map(({ parameters, readAt, ...row }) => ({ ...row, isRead: readAt !== null, params: (parameters ?? {}) as NotificationParams }));
}
