import type { ProfileStatus } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import type { NotificationKey } from "@/domain/notifications";
import { RUNNING } from "@/domain/request-flow";
import { activeJob, assertRole, managersOf, sharedComments, withManagers, type Tx, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { notify, recordDecision } from "@/server/events";
import { askForReview, lockProfile } from "./workers";

const runningJobsOf = (workerId: string) => ({ status: { in: RUNNING }, workOrders: { some: { ...activeJob, workerId } } });

/** Tells the owners of a worker's running jobs, because only they can decide what happens with the job. */
async function tellOwners(tx: Tx, workerId: string, key: NotificationKey, decisionId: string) {
  const jobs = await tx.maintenanceRequest.findMany({
    where: runningJobsOf(workerId),
    select: { id: true, title: true, ...withManagers },
  });
  for (const { id, title, ...managed } of jobs) await notify(tx, managersOf(managed), key, `${decisionId}:${id}`, { requestId: id, requestTitle: title });
}

/** A profile that an administrator can stop: it was sent at least once. */
export const canSuspend = (status: ProfileStatus | undefined) => status !== undefined && status !== "DRAFT" && status !== "SUSPENDED";

/** No new work for this worker. Running jobs go on, unless their owner replaces the worker. */
export async function suspendWorker(viewer: Viewer, workerId: string, reason: string) {
  assertRole(viewer, "SUPER_ADMIN");
  await db.$transaction(async (tx) => {
    await lockProfile(tx, workerId);
    const profile = await tx.workerProfile.findUnique({ where: { id: workerId }, select: { status: true, currentRevision: true } });
    if (!profile || profile.status === "DRAFT") throw new DomainError("NOT_FOUND");
    if (!canSuspend(profile.status)) throw new DomainError("ALREADY_DECIDED");
    await tx.workerProfile.update({
      where: { id: workerId },
      data: {
        status: "SUSPENDED",
        decisionReason: reason,
        decisionTime: new Date(),
        reviewedById: viewer.id,
        // The first version of the app did not save which version it approved.
        ...(profile.status === "APPROVED" ? { approvedRevision: profile.currentRevision } : {}),
      },
    });
    const { id } = await recordDecision(tx, viewer.id, workerId, "WORKER_SUSPENDED", reason);
    await notify(tx, workerId, "workerSuspended", id);
    await tellOwners(tx, workerId, "jobWorkerSuspended", id);
  });
}

/** Lifts a suspension. A profile that nobody has approved in its present form is checked first. */
export async function reinstateWorker(viewer: Viewer, workerId: string) {
  assertRole(viewer, "SUPER_ADMIN");
  await db.$transaction(async (tx) => {
    const profile = await tx.workerProfile.findUnique({ where: { id: workerId }, select: { currentRevision: true, approvedRevision: true, user: { select: { name: true } } } });
    if (!profile) throw new DomainError("NOT_FOUND");
    const isApproved = profile.approvedRevision === profile.currentRevision;
    const { count } = await tx.workerProfile.updateMany({
      where: { id: workerId, status: "SUSPENDED" },
      data: {
        status: isApproved ? "APPROVED" : "PENDING_REVIEW",
        decisionReason: null,
        decisionTime: new Date(),
        reviewedById: viewer.id,
      },
    });
    if (!count) throw new DomainError("ALREADY_DECIDED");
    const { id } = await recordDecision(tx, viewer.id, workerId, "WORKER_REINSTATED");
    await notify(tx, workerId, "workerReinstated", id);
    if (!isApproved) await askForReview(tx, profile.user.name, `${workerId}:${id}`);
  });
}

/** Switches an account off or on. Administrators are left out, so that nobody can lock everyone out. */
async function setActive(tx: Tx, viewer: Viewer, personId: string, isActive: boolean) {
  assertRole(viewer, "SUPER_ADMIN");
  const person = await tx.user.findUnique({ where: { id: personId }, select: { role: true } });
  if (!person) throw new DomainError("NOT_FOUND");
  if (person.role === "SUPER_ADMIN") throw new DomainError("NOT_ALLOWED");
  const { count } = await tx.user.updateMany({ where: { id: personId, isActive: !isActive }, data: { isActive } });
  if (!count) throw new DomainError("ALREADY_DECIDED");
  // Somebody else has to act on the running jobs from now on. Lists show since when they have been waiting.
  await tx.maintenanceRequest.updateMany({ where: runningJobsOf(personId), data: { version: { increment: 1 } } });
}

/** The person is logged out everywhere at once and can't log in again. Nothing of theirs is deleted. */
export async function switchOff(viewer: Viewer, personId: string, reason: string) {
  await db.$transaction(async (tx) => {
    await setActive(tx, viewer, personId, false);
    await tx.session.deleteMany({ where: { userId: personId } });
    const { id } = await recordDecision(tx, viewer.id, personId, "ACCOUNT_SWITCHED_OFF", reason);
    await tellOwners(tx, personId, "jobWorkerGone", id);
  });
}

export async function switchOn(viewer: Viewer, personId: string) {
  await db.$transaction(async (tx) => {
    await setActive(tx, viewer, personId, true);
    await recordDecision(tx, viewer.id, personId, "ACCOUNT_SWITCHED_ON");
  });
}

/** Marks something as hidden, or removes the mark. Works once, so that a second click changes nothing. */
const mark = (viewer: Viewer, reason: string | null) =>
  reason === null
    ? { from: { hiddenAt: { not: null } }, data: { hiddenAt: null, hiddenById: null, hiddenReason: null } }
    : { from: { hiddenAt: null }, data: { hiddenAt: new Date(), hiddenById: viewer.id, hiddenReason: reason } };

async function markComment(viewer: Viewer, commentId: string, reason: string | null) {
  assertRole(viewer, "SUPER_ADMIN");
  await db.$transaction(async (tx) => {
    const comment = await tx.comment.findFirst({ where: { id: commentId, ...sharedComments }, select: { authorId: true, request: { select: { id: true, title: true } } } });
    if (!comment) throw new DomainError("NOT_FOUND");
    const { from, data } = mark(viewer, reason);
    const { count } = await tx.comment.updateMany({ where: { id: commentId, ...from }, data });
    if (!count) throw new DomainError("ALREADY_DECIDED");
    const { id } = await recordDecision(tx, viewer.id, comment.authorId, reason === null ? "COMMENT_SHOWN" : "COMMENT_HIDDEN", reason);
    if (reason !== null) await notify(tx, comment.authorId, "commentHidden", id, { requestId: comment.request.id, requestTitle: comment.request.title, reason });
  });
}

export const hideComment = (viewer: Viewer, commentId: string, reason: string) => markComment(viewer, commentId, reason);
export const showComment = (viewer: Viewer, commentId: string) => markComment(viewer, commentId, null);

export type RatedBy = "tenant" | "owner";

/** Tenants and owners rate in tables of their own. */
async function ratingOf(tx: Tx, by: RatedBy, id: string) {
  const workOrder = { select: { request: { select: { id: true, title: true } } } } as const;
  const found =
    by === "tenant"
      ? await tx.tenantFeedback.findUnique({ where: { id }, select: { tenantId: true, workOrder } })
      : await tx.ownerFeedback.findUnique({ where: { id }, select: { ownerId: true, workOrder } });
  if (!found) throw new DomainError("NOT_FOUND");
  return { authorId: "tenantId" in found ? found.tenantId : found.ownerId, request: found.workOrder.request };
}

async function markRating(viewer: Viewer, by: RatedBy, ratingId: string, reason: string | null) {
  assertRole(viewer, "SUPER_ADMIN");
  await db.$transaction(async (tx) => {
    const { authorId, request } = await ratingOf(tx, by, ratingId);
    const { from, data } = mark(viewer, reason);
    const change = { where: { id: ratingId, ...from }, data };
    const { count } = by === "tenant" ? await tx.tenantFeedback.updateMany(change) : await tx.ownerFeedback.updateMany(change);
    if (!count) throw new DomainError("ALREADY_DECIDED");
    const { id } = await recordDecision(tx, viewer.id, authorId, reason === null ? "RATING_SHOWN" : "RATING_HIDDEN", reason);
    if (reason !== null) await notify(tx, authorId, "ratingHidden", id, { requestId: request.id, requestTitle: request.title, reason });
  });
}

export const hideRating = (viewer: Viewer, by: RatedBy, ratingId: string, reason: string) => markRating(viewer, by, ratingId, reason);
export const showRating = (viewer: Viewer, by: RatedBy, ratingId: string) => markRating(viewer, by, ratingId, null);
