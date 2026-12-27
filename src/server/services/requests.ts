import type { CommentAudience, Prisma, RequestStatus, Urgency } from "@prisma/client";
import { DomainError, type ErrorCode } from "@/domain/errors";
import type { Place } from "@/domain/places";
import { canCloseWithoutAnswer, RUNNING, tenantStateOf } from "@/domain/request-flow";
import { activeJob, assertRole, managedUnits, managersOf, visibleRequests, type Tx, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { notify, recordEvent } from "@/server/events";

const buildingFields = { name: true, address: true, area: true, regionId: true, ownerId: true, canManageUnitRequests: true } as const;

const withPeople = {
  unit: { select: { label: true, ownerId: true, building: { select: buildingFields } } },
  building: { select: buildingFields },
  tenancy: { select: { endedAt: true } },
  workOrders: { where: activeJob, select: { id: true, workerId: true, completedAt: true } },
} satisfies Prisma.MaintenanceRequestInclude;

/**
 * Loads a request the person may open, to change something about it. Anything else does not exist for them.
 * The row stays locked, always before the offers and the worker: so two people who decide at the same moment
 * wait for each other in turn, and the second one works with what the first one did.
 */
export async function requestFor(tx: Tx, viewer: Viewer, requestId: string) {
  await tx.$queryRaw`SELECT 1 FROM "MaintenanceRequest" WHERE "id" = ${requestId} FOR NO KEY UPDATE`;
  const request = await tx.maintenanceRequest.findFirst({ where: { AND: [{ id: requestId }, visibleRequests(viewer)] }, include: withPeople });
  // A request always has one of the two places.
  const building = request?.unit?.building ?? request?.building;
  if (!request || !building) throw new DomainError("NOT_FOUND");
  return {
    ...request,
    building,
    managers: managersOf(request),
    /** The tenant who has to know what happens. Nobody when no tenant is part of the request. */
    tenants: request.tenantId ? [request.tenantId] : [],
    tenant: tenantStateOf(request.tenancy),
    workOrder: request.workOrders[0] ?? null,
  };
}

/** What happened to a request that is no longer looking for a worker. `otherwise` when that is not the reason. */
export function whyNot(status: RequestStatus, otherwise: ErrorCode): ErrorCode {
  if (status === "CANCELLED") return "REQUEST_CANCELLED";
  return RUNNING.includes(status) ? "ALREADY_CHOSEN" : otherwise;
}

/** Moves a request on, but only from the status the caller expects. */
export async function moveRequest(tx: Tx, requestId: string, from: RequestStatus[], to: RequestStatus) {
  const { count } = await tx.maintenanceRequest.updateMany({
    where: { id: requestId, status: { in: from } },
    data: { status: to, version: { increment: 1 } },
  });
  if (count) return;
  const { status } = await tx.maintenanceRequest.findUniqueOrThrow({ where: { id: requestId }, select: { status: true } });
  // Only somebody who expected no worker yet has to read that there is one.
  const expectsNoWorker = from.includes("PROCUREMENT") && !from.includes("ASSIGNED");
  throw new DomainError(status === "CANCELLED" || expectsNoWorker ? whyNot(status, "REQUEST_CHANGED") : "REQUEST_CHANGED");
}

/** Two owners can handle the requests of a unit. The other one is told what this one decided. */
export async function tellOtherOwner(tx: Tx, viewer: Viewer, request: { id: string; title: string; managers: string[] }, decision: "ASKED" | "STOPPED" | "CHOSEN" | "REJECTED" | "CLOSED", eventId: string) {
  const others = request.managers.filter((id) => id !== viewer.id);
  await notify(tx, others, "otherOwnerDecided", eventId, { requestId: request.id, requestTitle: request.title, actorName: viewer.name, decision });
}

type Problem = { categoryId: string; title: string; description: string; urgency: Urgency };

async function assertCategory(tx: Tx, categoryId: string) {
  if (!(await tx.serviceCategory.count({ where: { id: categoryId, isActive: true } }))) throw new DomainError("INVALID_CHOICE", "categoryId");
}

/** Gives photos that this person just stored to their request. See `withPhotos`. */
export async function attachPhotos(tx: Tx, viewer: Viewer, requestId: string, photoIds: string[]) {
  if (photoIds.length) await tx.photo.updateMany({ where: { id: { in: photoIds }, addedById: viewer.id, requestId: null, removedAt: null }, data: { requestId } });
}

/** A tenant reports a problem in a unit they rent. */
export async function createRequest(viewer: Viewer, input: Problem & { tenancyId: string }, photoIds: string[] = []) {
  assertRole(viewer, "TENANT");
  return db.$transaction(async (tx) => {
    const tenancy = await tx.tenancy.findFirst({
      where: { id: input.tenancyId, tenantId: viewer.id, endedAt: null },
      include: { unit: { include: { building: true } } },
    });
    if (!tenancy) throw new DomainError("INVALID_CHOICE", "place");
    await assertCategory(tx, input.categoryId);
    const request = await tx.maintenanceRequest.create({
      data: { ...input, unitId: tenancy.unitId, tenantId: viewer.id, createdById: viewer.id },
    });
    await attachPhotos(tx, viewer, request.id, photoIds);
    await notify(tx, managersOf({ unit: tenancy.unit, building: null }), "maintenanceRequestCreated", request.id, {
      requestId: request.id,
      requestTitle: request.title,
      actorName: viewer.name,
      unitLabel: tenancy.unit.label,
      ...(request.urgency === "URGENT" && { isUrgent: true }),
    });
    return request;
  });
}

/**
 * An owner reports a problem: in a unit whose requests they handle, or in the shared parts of their building.
 * A tenant who lives in the unit becomes part of the request and checks the repair. When there are several, the one who came first.
 */
export async function reportAsOwner(viewer: Viewer, { place, ...problem }: Problem & { place: Place }, photoIds: string[] = []) {
  assertRole(viewer, "OWNER");
  return db.$transaction(async (tx) => {
    const unit =
      "unitId" in place
        ? await tx.unit.findFirst({
            where: { AND: [{ id: place.unitId, archivedAt: null }, managedUnits(viewer.id)] },
            include: {
              building: { select: buildingFields },
              tenancies: { where: { endedAt: null, tenant: { isActive: true } }, orderBy: { startedAt: "asc" }, take: 1, select: { id: true, tenantId: true } },
            },
          })
        : null;
    const building = "buildingId" in place ? await tx.building.findFirst({ where: { id: place.buildingId, ownerId: viewer.id, archivedAt: null }, select: { id: true, ownerId: true } }) : null;
    if (!unit && !building) throw new DomainError("INVALID_CHOICE", "place");
    await assertCategory(tx, problem.categoryId);
    const [tenancy] = unit?.tenancies ?? [];
    const request = await tx.maintenanceRequest.create({
      data: { ...problem, unitId: unit?.id, buildingId: building?.id, tenancyId: tenancy?.id, tenantId: tenancy?.tenantId, createdById: viewer.id },
    });
    await attachPhotos(tx, viewer, request.id, photoIds);
    const others = managersOf({ unit, building }).filter((id) => id !== viewer.id);
    await notify(tx, [...(tenancy ? [tenancy.tenantId] : []), ...others], "ownerReportedProblem", request.id, {
      requestId: request.id,
      requestTitle: request.title,
      actorName: viewer.name,
      unitLabel: unit?.label,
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
  return { id: tender.id, title: tender.title, workerIds: tender.offers.map((offer) => offer.workerId) };
}

/**
 * The tenant can cancel what they reported until a worker is chosen, the owner every request until the work is finished.
 * The owner has to give a reason, because the tenant and the worker are waiting for the repair.
 */
export async function cancelRequest(viewer: Viewer, requestId: string, reason: string | null) {
  assertRole(viewer, "TENANT", "OWNER");
  await db.$transaction(async (tx) => {
    const request = await requestFor(tx, viewer, requestId);
    const isOwner = viewer.role === "OWNER";
    if (!isOwner && request.createdById !== viewer.id) throw new DomainError("NOT_ALLOWED");
    if (isOwner && !reason) throw new DomainError("REASON_REQUIRED", "reason");
    await moveRequest(tx, requestId, isOwner ? ["SUBMITTED", "PROCUREMENT", "ASSIGNED", "IN_PROGRESS"] : ["SUBMITTED", "PROCUREMENT"], "CANCELLED");
    const tender = await closeOpenTender(tx, requestId, "CANCELLED");
    const event = await recordEvent(tx, viewer.id, requestId, "REQUEST_CANCELLED", reason);
    const params = { requestId, requestTitle: request.title };
    if (tender) await notify(tx, tender.workerIds, "tenderClosed", tender.id, { tenderId: tender.id, requestTitle: tender.title ?? request.title });
    const others = [...request.tenants, ...request.managers, ...(request.workOrder ? [request.workOrder.workerId] : [])].filter((id) => id !== viewer.id);
    await notify(tx, others, "requestCancelled", event.id, params);
  });
}

/** The owner answers a tenant that this is not going to be repaired. What an owner reported can only be cancelled. */
export async function rejectRequest(viewer: Viewer, requestId: string, reason: string) {
  assertRole(viewer, "OWNER");
  await db.$transaction(async (tx) => {
    const request = await requestFor(tx, viewer, requestId);
    if (request.createdById !== request.tenantId) throw new DomainError("NOT_ALLOWED");
    await moveRequest(tx, requestId, ["SUBMITTED"], "REJECTED");
    const event = await recordEvent(tx, viewer.id, requestId, "REQUEST_REJECTED", reason);
    await notify(tx, request.tenants, "requestRejected", event.id, { requestId, requestTitle: request.title });
    await tellOtherOwner(tx, viewer, request, "REJECTED", event.id);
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
        tenant: request.tenant,
        job: null,
      };
      if (!canCloseWithoutAnswer(state)) throw new DomainError("TOO_EARLY");
    }
    await moveRequest(tx, requestId, [request.status === "AWAITING_TENANT_CONFIRMATION" ? request.status : "TENANT_CONFIRMED"], "CLOSED");
    await tx.workOrder.updateMany({ where: { requestId, ...activeJob }, data: { closedAt: new Date() } });
    const event = await recordEvent(tx, viewer.id, requestId, "REQUEST_CLOSED");
    const people = [...request.tenants, ...(request.workOrder ? [request.workOrder.workerId] : [])];
    await notify(tx, people, "requestClosed", event.id, { requestId, requestTitle: request.title });
    await tellOtherOwner(tx, viewer, request, "CLOSED", event.id);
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
    const readers = [...request.tenants, ...request.managers, ...(audience === "JOB_PARTICIPANTS" && request.workOrder ? [request.workOrder.workerId] : [])];
    await notify(tx, readers.filter((id) => id !== viewer.id), "commentAdded", comment.id, {
      requestId,
      requestTitle: request.title,
      actorName: viewer.name,
    });
  });
}
