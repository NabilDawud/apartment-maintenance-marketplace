import type { NotificationParams } from "@/domain/notifications";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";

export async function unreadCount(viewer: Viewer) {
  return db.notification.count({ where: { recipientId: viewer.id, readAt: null } });
}

const PAGE = 50;

/** One page of a person's notifications, the newest first. */
export async function listNotifications(viewer: Viewer, page = 1) {
  const rows = await db.notification.findMany({
    where: { recipientId: viewer.id },
    // Several can be saved at the same moment. The id keeps their order, so that no page repeats or skips one.
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE,
    take: PAGE + 1,
    select: { id: true, messageKey: true, parameters: true, createdAt: true, readAt: true },
  });
  return {
    rows: rows.slice(0, PAGE).map(({ parameters, readAt, ...row }) => ({ ...row, isRead: readAt !== null, params: (parameters ?? {}) as NotificationParams })),
    hasMore: rows.length > PAGE,
  };
}
