import { DomainError } from "@/domain/errors";
import { assertRole, type Tx, type Viewer } from "@/server/access";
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
    await notify(tx, [job.tenantId, ...job.managers], "workStarted", event.id, job.params);
  });
}

export async function finishWork(viewer: Viewer, requestId: string, notes: string | null) {
  assertRole(viewer, "WORKER");
  await db.$transaction(async (tx) => {
    const job = await jobFor(tx, viewer, requestId);
    await moveRequest(tx, requestId, ["IN_PROGRESS"], "AWAITING_TENANT_CONFIRMATION");
    await tx.workOrder.update({ where: { id: job.workOrder.id }, data: { completedAt: new Date(), completionNotes: notes } });
    const event = await recordEvent(tx, viewer.id, requestId, "WORK_FINISHED", notes);
    // A tenant who moved out may not answer. Then the owner has to look, and needs to know.
    await notify(tx, [job.tenantId, ...(job.tenancy.endedAt ? job.managers : [])], "workCompletionReady", event.id, job.params);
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

/** The tenant says the problem is still there. The job goes back to the same worker. */
export async function sendBackWork(viewer: Viewer, requestId: string, reason: string) {
  assertRole(viewer, "TENANT");
  await db.$transaction(async (tx) => {
    const job = await jobFor(tx, viewer, requestId);
    await moveRequest(tx, requestId, ["AWAITING_TENANT_CONFIRMATION"], "IN_PROGRESS");
    await tx.workOrder.update({ where: { id: job.workOrder.id }, data: { completedAt: null } });
    const event = await recordEvent(tx, viewer.id, requestId, "WORK_SENT_BACK", reason);
    await notify(tx, [job.workOrder.workerId, ...job.managers], "workSentBack", event.id, job.params);
  });
}

/** The tenant can rate once they confirmed the work, the owner once the request is closed. Once each. */
export async function rateWorker(viewer: Viewer, requestId: string, rating: number, comment: string | null) {
  assertRole(viewer, "TENANT", "OWNER");
  const isTenant = viewer.role === "TENANT";
  try {
    await db.$transaction(async (tx) => {
      const job = await jobFor(tx, viewer, requestId);
      if (!(isTenant ? ["TENANT_CONFIRMED", "CLOSED"] : ["CLOSED"]).includes(job.status)) throw new DomainError("TOO_EARLY");
      const data = { workOrderId: job.workOrder.id, workerId: job.workOrder.workerId, rating, comment };
      if (isTenant) await tx.tenantFeedback.create({ data: { ...data, tenantId: viewer.id } });
      else await tx.ownerFeedback.create({ data: { ...data, ownerId: viewer.id } });
      await notify(tx, job.workOrder.workerId, isTenant ? "tenantFeedbackReceived" : "ownerFeedbackReceived", job.workOrder.id, { ...job.params, rating });
    });
  } catch (error) {
    if (isUniqueError(error)) throw new DomainError("ALREADY_RATED");
    throw error;
  }
}
