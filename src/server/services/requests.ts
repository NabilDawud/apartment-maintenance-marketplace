import type { CommentAudience, Prisma, RequestStatus, Urgency } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import { canCloseWithoutAnswer } from "@/domain/request-flow";
import { activeJob, assertRole, managersOf, visibleRequests, type Tx, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { notify, recordEvent } from "@/server/events";

const withPeople = {
  unit: { include: { building: { select: { name: true, address: true, area: true, ownerId: true, canManageUnitRequests: true } } } },
  tenancy: { select: { endedAt: true } },
  workOrders: { where: activeJob, select: { id: true, workerId: true, completedAt: true } },
} satisfies Prisma.MaintenanceRequestInclude;

/** Loads a request the person may open. Anything else does not exist for them. */
export async function requestFor(tx: Tx, viewer: Viewer, requestId: string) {
  const request = await tx.maintenanceRequest.findFirst({ where: { AND: [{ id: requestId }, visibleRequests(viewer)] }, include: withPeople });
  if (!request) throw new DomainError("NOT_FOUND");
  return { ...request, managers: managersOf(request.unit), workOrder: request.workOrders[0] ?? null };
}

/** Moves a request on, but only from the status the caller expects. */
export async function moveRequest(tx: Tx, requestId: string, from: RequestStatus[], to: RequestStatus) {
  const { count } = await tx.maintenanceRequest.updateMany({
    where: { id: requestId, status: { in: from } },
    data: { status: to, version: { increment: 1 } },
  });
  if (!count) throw new DomainError("REQUEST_CHANGED");
}

export async function createRequest(
  viewer: Viewer,
  input: { tenancyId: string; categoryId: string; title: string; description: string; urgency: Urgency },
) {
  assertRole(viewer, "TENANT");
  return db.$transaction(async (tx) => {
    const tenancy = await tx.tenancy.findFirst({
      where: { id: input.tenancyId, tenantId: viewer.id, endedAt: null },
      include: { unit: { include: { building: true } } },
    });
    if (!tenancy) throw new DomainError("INVALID_CHOICE", "tenancyId");
    if (!(await tx.serviceCategory.count({ where: { id: input.categoryId, isActive: true } }))) throw new DomainError("INVALID_CHOICE", "categoryId");
    const request = await tx.maintenanceRequest.create({
      data: { ...input, unitId: tenancy.unitId, tenantId: viewer.id, createdById: viewer.id },
    });
    await notify(tx, managersOf(tenancy.unit), "maintenanceRequestCreated", request.id, {
      requestId: request.id,
      requestTitle: request.title,
      actorName: viewer.name,
      unitLabel: tenancy.unit.label,
    });
    return request;
  });
}

/** Ends the open round of offers. Returns the workers who had an offer in it. */
export async function closeOpenTender(tx: Tx, requestId: string, state: "CANCELLED" | "CLOSED_NO_AWARD") {
  const tender = await tx.procurement.findFirst({
    where: { requestId, state: "OPEN" },
    include: { offers: { where: { state: "SUBMITTED" }, select: { workerId: true } } },
  });
  if (!tender) return null;
  const { count } = await tx.procurement.updateMany({ where: { id: tender.id, state: "OPEN" }, data: { state, closedAt: new Date() } });
  if (!count) throw new DomainError("REQUEST_CHANGED");
  await tx.offer.updateMany({ where: { procurementId: tender.id, state: "SUBMITTED" }, data: { state: "NOT_SELECTED" } });
  return { id: tender.id, workerIds: tender.offers.map((offer) => offer.workerId) };
}

/**
 * The tenant can cancel until a worker is chosen, the owner until the work is finished.
 * The owner has to give a reason, because the tenant and the worker are waiting for the repair.
 */
export async function cancelRequest(viewer: Viewer, requestId: string, reason: string | null) {
  assertRole(viewer, "TENANT", "OWNER");
  await db.$transaction(async (tx) => {
    const request = await requestFor(tx, viewer, requestId);
    const isOwner = viewer.role === "OWNER";
    if (isOwner && !reason) throw new DomainError("REASON_REQUIRED", "reason");
    await moveRequest(tx, requestId, isOwner ? ["SUBMITTED", "PROCUREMENT", "ASSIGNED", "IN_PROGRESS"] : ["SUBMITTED", "PROCUREMENT"], "CANCELLED");
    const tender = await closeOpenTender(tx, requestId, "CANCELLED");
    const event = await recordEvent(tx, viewer.id, requestId, "REQUEST_CANCELLED", reason);
    const params = { requestId, requestTitle: request.title };
    if (tender) await notify(tx, tender.workerIds, "tenderClosed", tender.id, { tenderId: tender.id, requestTitle: request.title });
    const others = [request.tenantId, ...request.managers, ...(request.workOrder ? [request.workOrder.workerId] : [])].filter((id) => id !== viewer.id);
    await notify(tx, others, "requestCancelled", event.id, params);
  });
}

export async function rejectRequest(viewer: Viewer, requestId: string, reason: string) {
  assertRole(viewer, "OWNER");
  await db.$transaction(async (tx) => {
    const request = await requestFor(tx, viewer, requestId);
    await moveRequest(tx, requestId, ["SUBMITTED"], "REJECTED");
    const event = await recordEvent(tx, viewer.id, requestId, "REQUEST_REJECTED", reason);
    await notify(tx, request.tenantId, "requestRejected", event.id, { requestId, requestTitle: request.title });
  });
}

export async function closeRequest(viewer: Viewer, requestId: string) {
  assertRole(viewer, "OWNER");
  await db.$transaction(async (tx) => {
    const request = await requestFor(tx, viewer, requestId);
    if (request.status === "AWAITING_TENANT_CONFIRMATION") {
      const state = {
        status: request.status,
        tender: null,
        completedAt: request.workOrder?.completedAt ?? request.updatedAt,
        tenancyEnded: request.tenancy.endedAt !== null,
        job: null,
      };
      if (!canCloseWithoutAnswer(state)) throw new DomainError("TOO_EARLY");
    }
    await moveRequest(tx, requestId, [request.status === "AWAITING_TENANT_CONFIRMATION" ? request.status : "TENANT_CONFIRMED"], "CLOSED");
    await tx.workOrder.updateMany({ where: { requestId, ...activeJob }, data: { closedAt: new Date() } });
    const event = await recordEvent(tx, viewer.id, requestId, "REQUEST_CLOSED");
    const people = [request.tenantId, ...(request.workOrder ? [request.workOrder.workerId] : [])];
    await notify(tx, people, "requestClosed", event.id, { requestId, requestTitle: request.title });
  });
}

/** Until a worker is chosen, comments are only for the tenant and the owner. The worker who comes later does not read them either. */
export async function addComment(viewer: Viewer, requestId: string, text: string, wanted: CommentAudience) {
  assertRole(viewer, "TENANT", "OWNER", "WORKER");
  await db.$transaction(async (tx) => {
    const request = await requestFor(tx, viewer, requestId);
    if (viewer.role === "WORKER" && wanted !== "JOB_PARTICIPANTS") throw new DomainError("NOT_ALLOWED");
    const audience = request.workOrder ? wanted : "TENANT_OWNER";
    const comment = await tx.comment.create({ data: { requestId, authorId: viewer.id, text, audience } });
    const readers = [request.tenantId, ...request.managers, ...(audience === "JOB_PARTICIPANTS" && request.workOrder ? [request.workOrder.workerId] : [])];
    await notify(tx, readers.filter((id) => id !== viewer.id), "commentAdded", comment.id, {
      requestId,
      requestTitle: request.title,
      actorName: viewer.name,
    });
  });
}
