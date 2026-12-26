import type { Prisma } from "@prisma/client";
import { normalizeCode } from "@/domain/codes";
import { DomainError } from "@/domain/errors";
import { FINISHED } from "@/domain/request-flow";
import { assertRole, type Tx, type Viewer } from "@/server/access";
import { db, isUniqueError } from "@/server/db";
import { notify, recordEvent } from "@/server/events";

export type Decision = "APPROVED" | "REJECTED";

const withNames = { select: { label: true, building: { select: { name: true } } } } as const;
const namesOf = (unit: { label: string; building: { name: string } }) => ({ unitLabel: unit.label, buildingName: unit.building.name });

/**
 * Joining a unit and archiving it take turns: whoever comes second waits, and then reads what the first one did.
 * The unit is always locked before the requests to join it.
 */
export const holdUnit = (tx: Tx, unitId: string) => tx.$queryRaw`SELECT 1 FROM "Unit" WHERE "id" = ${unitId} FOR NO KEY UPDATE`;
export const holdUnitsOf = (tx: Tx, buildingId: string) => tx.$queryRaw`SELECT 1 FROM "Unit" WHERE "buildingId" = ${buildingId} AND "archivedAt" IS NULL ORDER BY "id" FOR NO KEY UPDATE`;

export async function findUnitByCode(typed: string, tx: Tx = db) {
  const code = normalizeCode(typed);
  if (!code) throw new DomainError("REQUIRED", "code");
  const unit = await tx.unit.findFirst({
    where: { joinCode: code, archivedAt: null, building: { archivedAt: null } },
    select: { id: true, label: true, type: true, ownerId: true, building: { select: { name: true, ownerId: true } } },
  });
  if (unit) return unit;
  // Buildings used to have a code of their own, and people may still have it.
  const building = await tx.building.count({ where: { joinCode: code, archivedAt: null } });
  throw new DomainError(building ? "BUILDING_CODE" : "CODE_NOT_FOUND", "code");
}

/** With a unit's code, a tenant asks to join it and an owner asks to have it moved to their account. */
export async function askToJoin(viewer: Viewer, typedCode: string) {
  assertRole(viewer, "TENANT", "OWNER");
  const { id: unitId } = await findUnitByCode(typedCode);
  try {
    return await db.$transaction(async (tx) => {
      await holdUnit(tx, unitId);
      const unit = await findUnitByCode(typedCode, tx);
      const names = { ...namesOf(unit), actorName: viewer.name };
      if (viewer.role === "TENANT") {
        if (await tx.tenancy.count({ where: { tenantId: viewer.id, unitId, endedAt: null } })) throw new DomainError("ALREADY_MEMBER", "code");
        const request = await tx.membershipRequest.create({ data: { tenantId: viewer.id, unitId } });
        await notify(tx, unit.ownerId, "membershipRequested", request.id, names);
      } else {
        if (unit.ownerId === viewer.id) throw new DomainError("ALREADY_OWNER", "code");
        const request = await tx.unitOwnershipRequest.create({ data: { applicantId: viewer.id, unitId } });
        await notify(tx, unit.building.ownerId, "unitOwnershipRequested", request.id, names);
      }
      return unit;
    });
  } catch (error) {
    if (isUniqueError(error)) throw new DomainError("ALREADY_ASKED", "code");
    throw error;
  }
}

/** Takes back a request that has not been answered yet. */
export async function withdrawJoinRequest(viewer: Viewer, requestId: string) {
  const data = { state: "WITHDRAWN", decidedById: viewer.id, decisionTime: new Date() } as const;
  const { count } =
    viewer.role === "OWNER"
      ? await db.unitOwnershipRequest.updateMany({ where: { id: requestId, applicantId: viewer.id, state: "PENDING" }, data })
      : await db.membershipRequest.updateMany({ where: { id: requestId, tenantId: viewer.id, state: "PENDING" }, data });
  if (!count) throw new DomainError("ALREADY_DECIDED");
}

export async function decideMembership(viewer: Viewer, requestId: string, decision: Decision) {
  assertRole(viewer, "OWNER");
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Unit" WHERE "id" = (SELECT "unitId" FROM "MembershipRequest" WHERE "id" = ${requestId}) FOR NO KEY UPDATE`;
    const request = await tx.membershipRequest.findFirst({
      where: { id: requestId, unit: { ownerId: viewer.id } },
      include: { tenant: { select: { isActive: true } }, unit: { include: { building: { select: { name: true } } } } },
    });
    if (!request) throw new DomainError("NOT_FOUND");
    // With the field, the explanation stays beside the request. Otherwise the page refreshes, and both are gone.
    if (decision === "APPROVED" && !request.tenant.isActive) throw new DomainError("PERSON_SWITCHED_OFF", "joinRequestId");
    const { count } = await tx.membershipRequest.updateMany({
      where: { id: requestId, state: "PENDING" },
      data: { state: decision, decidedById: viewer.id, decisionTime: new Date() },
    });
    if (!count) throw new DomainError("ALREADY_DECIDED");
    if (decision === "APPROVED") {
      const active = await tx.tenancy.count({ where: { tenantId: request.tenantId, unitId: request.unitId, endedAt: null } });
      if (!active) {
        const tenancy = await tx.tenancy.create({ data: { tenantId: request.tenantId, unitId: request.unitId, membershipReqId: request.id } });
        await bringRequestsBack(tx, tenancy);
      }
    }
    await notify(tx, request.tenantId, "membershipDecided", request.id, { ...namesOf(request.unit), decision });
  });
}

/** Somebody who comes back lives there again, so their open requests are theirs to answer. Nothing else about them changes. */
async function bringRequestsBack(tx: Tx, { id: tenancyId, tenantId, unitId }: { id: string; tenantId: string; unitId: string }) {
  const open = await tx.maintenanceRequest.findMany({ where: { tenantId, unitId, status: { notIn: FINISHED } }, select: { id: true, updatedAt: true } });
  for (const { id, updatedAt } of open) await tx.maintenanceRequest.update({ where: { id }, data: { tenancyId, updatedAt } });
}

async function rejectWaitingOwners(tx: Tx, viewer: Viewer, unit: Prisma.UnitWhereInput) {
  const answered = await tx.unitOwnershipRequest.updateManyAndReturn({
    where: { state: "PENDING", unit },
    data: { state: "REJECTED", decidedById: viewer.id, decisionTime: new Date() },
    select: { id: true, applicantId: true, unit: withNames },
  });
  for (const request of answered) await notify(tx, request.applicantId, "unitOwnershipDecided", request.id, { ...namesOf(request.unit), decision: "REJECTED" });
}

/** Answers everyone who is still waiting for units that are about to be archived, also when their account is switched off. */
export async function rejectWaiting(tx: Tx, viewer: Viewer, unit: Prisma.UnitWhereInput) {
  await rejectWaitingOwners(tx, viewer, unit);
  const answered = await tx.membershipRequest.updateManyAndReturn({
    where: { state: "PENDING", unit },
    data: { state: "REJECTED", decidedById: viewer.id, decisionTime: new Date() },
    select: { id: true, tenantId: true, unit: withNames },
  });
  for (const request of answered) await notify(tx, request.tenantId, "membershipDecided", request.id, { ...namesOf(request.unit), decision: "REJECTED" });
}

export async function decideOwnership(viewer: Viewer, requestId: string, decision: Decision) {
  assertRole(viewer, "OWNER");
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Unit" WHERE "id" = (SELECT "unitId" FROM "UnitOwnershipRequest" WHERE "id" = ${requestId}) FOR NO KEY UPDATE`;
    const request = await tx.unitOwnershipRequest.findFirst({
      where: { id: requestId, unit: { building: { ownerId: viewer.id } } },
      include: { applicant: { select: { name: true, isActive: true } }, unit: { include: { building: { select: { name: true } } } } },
    });
    if (!request) throw new DomainError("NOT_FOUND");
    if (decision === "APPROVED" && !request.applicant.isActive) throw new DomainError("PERSON_SWITCHED_OFF", "joinRequestId");
    const names = namesOf(request.unit);
    const { count } = await tx.unitOwnershipRequest.updateMany({
      where: { id: requestId, state: "PENDING" },
      data: { state: decision, decidedById: viewer.id, decisionTime: new Date() },
    });
    if (!count) throw new DomainError("ALREADY_DECIDED");
    if (decision === "APPROVED") {
      await tx.unit.update({ where: { id: request.unitId }, data: { ownerId: request.applicantId } });
      await rejectWaitingOwners(tx, viewer, { id: request.unitId });
      const before = request.unit.ownerId;
      if (before !== viewer.id) await notify(tx, before, "unitMoved", request.id, names);
      await tellTenants(tx, request.unit, request.applicant.name, request.id);
    }
    await notify(tx, request.applicantId, "unitOwnershipDecided", request.id, { ...names, decision });
  });
}

/**
 * A unit that belongs to somebody else goes back to the owner of the building. Its owner can give it back,
 * and the owner of the building can take it back, as they can give it to another owner.
 * Tenants and open requests stay. Returns whether its owner gave it back.
 */
export async function returnUnit(viewer: Viewer, unitId: string) {
  assertRole(viewer, "OWNER");
  const now = new Date();
  return db.$transaction(async (tx) => {
    const unit = await tx.unit.findFirst({
      where: { id: unitId, archivedAt: null, OR: [{ ownerId: viewer.id }, { building: { ownerId: viewer.id } }] },
      include: { building: { select: { name: true, ownerId: true, owner: { select: { name: true } } } } },
    });
    if (!unit) throw new DomainError("NOT_FOUND");
    const { ownerId: before, building } = unit;
    if (before === building.ownerId) throw new DomainError("ALREADY_DECIDED");
    // Only from the owner on the screen: it may have moved on in the meantime.
    const { count } = await tx.unit.updateMany({ where: { id: unitId, ownerId: before, archivedAt: null }, data: { ownerId: building.ownerId } });
    if (!count) throw new DomainError("ALREADY_DECIDED");
    const eventId = `${unitId}:${now.toISOString()}`;
    const names = { ...namesOf(unit), actorName: viewer.name };
    const isGiven = viewer.id === before;
    if (isGiven) await notify(tx, building.ownerId, "unitGivenBack", eventId, names);
    else await notify(tx, before, "unitTakenBack", eventId, names);
    await tellTenants(tx, unit, building.owner.name, eventId);
    return isGiven;
  });
}

/** The people who live in a unit read who its owner is now. */
async function tellTenants(tx: Tx, unit: { id: string; label: string; building: { name: string } }, personName: string, eventId: string) {
  const tenants = await tx.tenancy.findMany({ where: { unitId: unit.id, endedAt: null }, select: { tenantId: true } });
  await notify(tx, tenants.map(({ tenantId }) => tenantId), "unitOwnerChanged", eventId, { ...namesOf(unit), personName });
}

/** The unit's owner records that a tenant moved out, or the tenant leaves. Open requests stay open, and say so. */
export async function endTenancy(viewer: Viewer, tenancyId: string) {
  assertRole(viewer, "OWNER", "TENANT");
  await db.$transaction(async (tx) => {
    const tenancy = await tx.tenancy.findFirst({
      where: { id: tenancyId, ...(viewer.role === "OWNER" ? { unit: { ownerId: viewer.id } } : { tenantId: viewer.id }) },
      include: { unit: { include: { building: { select: { name: true } } } } },
    });
    if (!tenancy) throw new DomainError("NOT_FOUND");
    const { count } = await tx.tenancy.updateMany({ where: { id: tenancyId, endedAt: null }, data: { endedAt: new Date(), endedById: viewer.id } });
    if (!count) throw new DomainError("ALREADY_DECIDED");
    const open = await tx.maintenanceRequest.findMany({ where: { tenancyId, status: { notIn: FINISHED } }, select: { id: true } });
    for (const { id } of open) await recordEvent(tx, viewer.id, id, "TENANT_MOVED_OUT");
    const names = { ...namesOf(tenancy.unit), actorName: viewer.name };
    if (viewer.role === "OWNER") await notify(tx, tenancy.tenantId, "tenancyEnded", tenancy.id, names);
    else await notify(tx, tenancy.unit.ownerId, "tenantLeft", tenancy.id, names);
  });
}
