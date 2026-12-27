import type { Prisma } from "@prisma/client";
import type { NotificationKey, NotificationParams } from "@/domain/notifications";
import { isPushed } from "@/domain/push";
import type { Tx } from "./access";
import { addNews } from "./news";

/**
 * Tells people about something that happened. `eventId` names the single event (an offer version, a message),
 * so every new offer or message is announced and a repeated call is not.
 */
export async function notify(
  tx: Tx,
  recipients: string | string[],
  key: NotificationKey,
  eventId: string,
  parameters: NotificationParams = {},
) {
  const ids = [...new Set([recipients].flat())];
  const added = await tx.notification.createManyAndReturn({
    data: ids.map((recipientId) => ({
      recipientId,
      eventType: key,
      messageKey: key,
      resourceId: eventId,
      parameters: parameters as Prisma.InputJsonObject,
      deduplicationKey: `${key}:${eventId}:${recipientId}`,
    })),
    skipDuplicates: true,
    select: { id: true },
  });
  if (isPushed(key, parameters)) addNews(added.map(({ id }) => id));
}

export const requestEvents = [
  "TENDER_OPENED",
  "TENDER_CHANGED",
  "TENDER_CLOSED",
  "WORKER_CHOSEN",
  "JOB_TAKEN_BACK",
  "JOB_GIVEN_BACK",
  "WORK_STARTED",
  "WORK_FINISHED",
  "WORK_SENT_BACK",
  "WORK_CONFIRMED",
  "TENANT_MOVED_OUT",
  "REQUEST_CLOSED",
  "REQUEST_CANCELLED",
  "REQUEST_REJECTED",
] as const;

export type RequestEvent = (typeof requestEvents)[number];

/** What administrators decide about a person. `people.decisions` in src/messages has the texts. */
export const personEvents = [
  "PROFILE_APPROVED",
  "PROFILE_RETURNED",
  "PROFILE_REJECTED",
  "WORKER_SUSPENDED",
  "WORKER_REINSTATED",
  "ACCOUNT_SWITCHED_OFF",
  "ACCOUNT_SWITCHED_ON",
  "COMMENT_HIDDEN",
  "COMMENT_SHOWN",
  "RATING_HIDDEN",
  "RATING_SHOWN",
  "PHOTO_REMOVED",
] as const;

export type PersonEvent = (typeof personEvents)[number];

/** Remembers a decision about a person. Only administrators read it. */
export async function recordDecision(tx: Tx, actorId: string, personId: string, action: PersonEvent, reason: string | null = null) {
  return tx.auditEvent.create({ data: { actorId, action, resourceType: "PERSON", resourceId: personId, reason } });
}

/** Adds a line to the history of a request. Everyone on the request can read it, so it never contains prices. */
export async function recordEvent(tx: Tx, actorId: string, requestId: string, action: RequestEvent, reason?: string | null) {
  return tx.auditEvent.create({ data: { actorId, action, resourceType: "REQUEST", resourceId: requestId, reason: reason || null } });
}
