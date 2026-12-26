import { DomainError } from "@/domain/errors";
import { activeJob, assertRole, availableWorker, type Tx, type Viewer } from "@/server/access";
import { db, isUniqueError } from "@/server/db";
import { notify, recordEvent } from "@/server/events";
import { moveRequest, requestFor } from "./requests";

async function jobFor(tx: Tx, viewer: Viewer, requestId: string) {
  const request = await requestFor(tx, viewer, requestId);
  if (!request.workOrder) throw new DomainError("REQUEST_CHANGED");
  return { ...request, workOrder: request.workOrder, params: { requestId, requestTitle: request.title, actorName: viewer.name } };
}

export async function startWork(viewer: Viewer, requestId: string) {
  assertRole(viewer, "WORKER");
  await db.$transaction(async (tx) => {
    const job = await jobFor(tx, viewer, requestId);
    await moveRequest(tx, requestId, ["ASSIGNED"], "IN_PROGRESS");
    await tx.workOrder.update({ where: { id: job.workOrder.id }, data: { startedAt: new Date() } });
    const event = await recordEvent(tx, viewer.id, requestId, "WORK_STARTED");
    await notify(tx, [...job.tenants, ...job.managers], "workStarted", event.id, job.params);
  });
}

/** Returns who checks the repair now. */
export async function finishWork(viewer: Viewer, requestId: string, notes: string | null) {
  assertRole(viewer, "WORKER");
  return db.$transaction(async (tx) => {
    const job = await jobFor(tx, viewer, requestId);
    await moveRequest(tx, requestId, ["IN_PROGRESS"], "AWAITING_TENANT_CONFIRMATION");
    await tx.workOrder.update({ where: { id: job.workOrder.id }, data: { completedAt: new Date(), completionNotes: notes } });
    const event = await recordEvent(tx, viewer.id, requestId, "WORK_FINISHED", notes);
    // When no tenant lives there, the owner has to look, and needs to know.
    const checker = job.tenant === "here" ? ("tenant" as const) : ("owner" as const);
    await notify(tx, checker === "tenant" ? job.tenants : job.managers, "workCompletionReady", event.id, job.params);
    return checker;
  });
}

export async function confirmWork(viewer: Viewer, requestId: string) {
  assertRole(viewer, "TENANT");
  await db.$transaction(async (tx) => {
    const job = await jobFor(tx, viewer, requestId);
    await moveRequest(tx, requestId, ["AWAITING_TENANT_CONFIRMATION"], "TENANT_CONFIRMED");
    await tx.workOrder.update({ where: { id: job.workOrder.id }, data: { confirmedAt: new Date() } });
    const event = await recordEvent(tx, viewer.id, requestId, "WORK_CONFIRMED");
    await notify(tx, [...job.managers, job.workOrder.workerId], "workConfirmed", event.id, job.params);
  });
}

/** The problem is still there, says the tenant, or the owner when no tenant lives there. The job goes back to the same worker. */
export async function sendBackWork(viewer: Viewer, requestId: string, reason: string) {
  assertRole(viewer, "TENANT", "OWNER");
  const isOwner = viewer.role === "OWNER";
  await db.$transaction(async (tx) => {
    const job = await jobFor(tx, viewer, requestId);
    if (isOwner && job.tenant === "here") throw new DomainError("NOT_ALLOWED");
    await moveRequest(tx, requestId, ["AWAITING_TENANT_CONFIRMATION"], "IN_PROGRESS");
    await tx.workOrder.update({ where: { id: job.workOrder.id }, data: { completedAt: null } });
    const event = await recordEvent(tx, viewer.id, requestId, "WORK_SENT_BACK", reason);
    const others = [job.workOrder.workerId, ...job.managers, ...job.tenants].filter((id) => id !== viewer.id);
    await notify(tx, others, isOwner ? "workSentBackByOwner" : "workSentBack", event.id, job.params);
  });
}

/**
 * Makes the other offers of a round count again when the chosen worker does not do the job.
 * Null when none of them can be chosen now: then the owner has to ask for new ones.
 */
async function reopenRound(tx: Tx, procurementId: string, now: Date) {
  const others = { procurementId, state: "NOT_SELECTED" } as const;
  if (!(await tx.offer.count({ where: { ...others, validUntil: { gt: now }, worker: availableWorker } }))) return null;
  const offers = await tx.offer.findMany({ where: others, select: { workerId: true } });
  await tx.offer.updateMany({ where: others, data: { state: "SUBMITTED" } });
  await tx.procurement.update({ where: { id: procurementId }, data: { state: "OPEN", awardedAt: null, closedAt: null } });
  return offers.map((offer) => offer.workerId);
}

/** Ends a job before the work is finished. The request goes back to choosing a worker, and the job stays saved with the reason. */
async function endJob(tx: Tx, viewer: Viewer, requestId: string, reason: string) {
  const now = new Date();
  const job = await jobFor(tx, viewer, requestId);
  await moveRequest(tx, requestId, ["ASSIGNED", "IN_PROGRESS"], "PROCUREMENT");
  const { count } = await tx.workOrder.updateMany({ where: { id: job.workOrder.id, ...activeJob }, data: { endedAt: now, endedById: viewer.id, endReason: reason } });
  if (!count) throw new DomainError("REQUEST_CHANGED");

  const { workerId } = job.workOrder;
  const { acceptedOfferId } = await tx.workOrder.findUniqueOrThrow({ where: { id: job.workOrder.id }, select: { acceptedOfferId: true } });
  const { procurementId, procurement } = await tx.offer.update({
    where: { id: acceptedOfferId },
    data: { state: "DECLINED" },
    select: { procurementId: true, procurement: { select: { title: true } } },
  });
  // Workers who don't have the job read the title that the owner wrote for them.
  const titleForWorkers = procurement.title ?? job.title;
  await tx.tenderInvitation.upsert({
    where: { procurementId_workerId: { procurementId, workerId } },
    create: { procurementId, workerId, response: "DECLINED" },
    update: { response: "DECLINED" },
  });
  const waiting = await reopenRound(tx, procurementId, now);
  if (waiting) await notify(tx, waiting, "offerOpenAgain", job.workOrder.id, { tenderId: procurementId, requestTitle: titleForWorkers });
  return { ...job, workerId, tenderId: procurementId, titleForWorkers };
}

/** The worker does not come, or does not finish: the owner takes the job back and chooses someone else. */
export async function takeBackJob(viewer: Viewer, requestId: string, reason: string) {
  assertRole(viewer, "OWNER");
  await db.$transaction(async (tx) => {
    const job = await endJob(tx, viewer, requestId, reason);
    const event = await recordEvent(tx, viewer.id, requestId, "JOB_TAKEN_BACK", reason);
    // The worker can't open the request any more, but the page of the offer says what happened.
    await notify(tx, job.workerId, "jobTakenBack", event.id, { tenderId: job.tenderId, requestTitle: job.titleForWorkers });
    await notify(tx, [...job.tenants, ...job.managers.filter((id) => id !== viewer.id)], "workerReplaced", event.id, job.params);
  });
}

/** The worker can't do the job. Returns the tender, whose page stays open for them. */
export async function giveBackJob(viewer: Viewer, requestId: string, reason: string) {
  assertRole(viewer, "WORKER");
  return db.$transaction(async (tx) => {
    const job = await endJob(tx, viewer, requestId, reason);
    const event = await recordEvent(tx, viewer.id, requestId, "JOB_GIVEN_BACK", reason);
    await notify(tx, job.managers, "jobGivenBack", event.id, job.params);
    await notify(tx, job.tenants, "workerReplaced", event.id, job.params);
    return job.tenderId;
  });
}

/** The tenant can rate once they confirmed the work, an owner once the request is closed. Once each, also when two owners handle the request. */
export async function rateWorker(viewer: Viewer, requestId: string, rating: number, comment: string | null) {
  assertRole(viewer, "TENANT", "OWNER");
  const isTenant = viewer.role === "TENANT";
  try {
    await db.$transaction(async (tx) => {
      const job = await jobFor(tx, viewer, requestId);
      if (!(isTenant ? ["TENANT_CONFIRMED", "CLOSED"] : ["CLOSED"]).includes(job.status)) throw new DomainError("TOO_EARLY");
      const data = { workOrderId: job.workOrder.id, workerId: job.workOrder.workerId, rating, comment };
      const { id } = isTenant
        ? await tx.tenantFeedback.create({ data: { ...data, tenantId: viewer.id } })
        : await tx.ownerFeedback.create({ data: { ...data, ownerId: viewer.id } });
      await notify(tx, job.workOrder.workerId, isTenant ? "tenantFeedbackReceived" : "ownerFeedbackReceived", id, { ...job.params, rating });
    });
  } catch (error) {
    if (isUniqueError(error)) throw new DomainError("ALREADY_RATED");
    throw error;
  }
}
