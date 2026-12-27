import type { Prisma, UnitType } from "@prisma/client";
import { newJoinCode } from "@/domain/codes";
import { dateInput } from "@/domain/dates";
import { DomainError } from "@/domain/errors";
import { FINISHED } from "@/domain/request-flow";
import { assertRole, type Tx, type Viewer } from "@/server/access";
import { db, isUniqueError } from "@/server/db";
import { holdUnit, holdUnitsOf, rejectWaiting } from "./memberships";

export type BuildingInput = { name: string; address: string; area: string; regionId: string; canManageUnitRequests: boolean };
export type UnitsInput = { labels: string[]; type: UnitType; floor: string | null };

const MAX_UNITS_AT_ONCE = 60;

const inUse: Prisma.UnitWhereInput = {
  OR: [{ tenancies: { some: { endedAt: null } } }, { requests: { some: { status: { notIn: FINISHED } } } }],
};

async function insertUnits(tx: Tx, buildingId: string, ownerId: string, { labels, type, floor }: UnitsInput) {
  const wanted = [...new Set(labels)];
  if (wanted.length > MAX_UNITS_AT_ONCE) throw new DomainError("TOO_MANY_UNITS", "labels");
  const existing = await tx.unit.findMany({ where: { buildingId, label: { in: wanted } } });
  const taken = existing.filter((unit) => !unit.archivedAt).map((unit) => unit.label);
  if (taken.length) throw new DomainError("LABEL_TAKEN", "labels", taken.join(", "));
  // A label that was archived earlier comes back as the same unit, with its history and a new code.
  for (const unit of existing) {
    await tx.unit.update({ where: { id: unit.id }, data: { archivedAt: null, ownerId, type, floor, joinCode: newJoinCode() } });
  }
  const fresh = wanted.filter((label) => !existing.some((unit) => unit.label === label));
  await tx.unit.createMany({ data: fresh.map((label) => ({ buildingId, ownerId, label, type, floor, joinCode: newJoinCode() })) });
  return wanted.length;
}

async function assertRegion(tx: Tx, regionId: string) {
  if (!(await tx.serviceArea.count({ where: { id: regionId, isActive: true } }))) throw new DomainError("INVALID_CHOICE", "regionId");
}

export async function createBuilding(viewer: Viewer, input: BuildingInput, units: UnitsInput | null) {
  assertRole(viewer, "OWNER");
  return db.$transaction(async (tx) => {
    await assertRegion(tx, input.regionId);
    const building = await tx.building.create({ data: { ...input, ownerId: viewer.id, joinCode: newJoinCode() } });
    if (units?.labels.length) await insertUnits(tx, building.id, viewer.id, units);
    return building;
  });
}

async function ownBuilding(tx: Tx, viewer: Viewer, buildingId: string) {
  assertRole(viewer, "OWNER");
  const building = await tx.building.findFirst({ where: { id: buildingId, ownerId: viewer.id, archivedAt: null } });
  if (!building) throw new DomainError("NOT_FOUND");
  return building;
}

export async function addUnits(viewer: Viewer, buildingId: string, units: UnitsInput) {
  return db.$transaction(async (tx) => {
    await ownBuilding(tx, viewer, buildingId);
    return insertUnits(tx, buildingId, viewer.id, units);
  });
}

export async function updateBuilding(viewer: Viewer, buildingId: string, input: BuildingInput) {
  await ownBuilding(db, viewer, buildingId);
  await assertRegion(db, input.regionId);
  await db.building.update({ where: { id: buildingId }, data: input });
}

export async function archiveBuilding(viewer: Viewer, buildingId: string) {
  await db.$transaction(async (tx) => {
    await ownBuilding(tx, viewer, buildingId);
    await holdUnitsOf(tx, buildingId);
    const [units, shared] = await Promise.all([
      tx.unit.count({ where: { buildingId, archivedAt: null, OR: [inUse, { ownerId: { not: viewer.id } }] } }),
      tx.maintenanceRequest.count({ where: { buildingId, status: { notIn: FINISHED } } }),
    ]);
    if (units || shared) throw new DomainError("BUILDING_IN_USE");
    await rejectWaiting(tx, viewer, { buildingId });
    await tx.unit.updateMany({ where: { buildingId, archivedAt: null }, data: { archivedAt: new Date() } });
    await tx.building.update({ where: { id: buildingId }, data: { archivedAt: new Date() } });
  });
}

/** The building owner names and archives units, even those that belong to someone else's account. */
async function unitInOwnBuilding(tx: Tx, viewer: Viewer, unitId: string) {
  assertRole(viewer, "OWNER");
  const unit = await tx.unit.findFirst({ where: { id: unitId, archivedAt: null, building: { ownerId: viewer.id, archivedAt: null } } });
  if (!unit) throw new DomainError("NOT_FOUND");
  return unit;
}

/** An archived unit gives up its name for a new one: "5" becomes "5 (2026-12-24)", and the next one of that day "5 (2026-12-24, 2)". */
async function archivedLabel(tx: Tx, buildingId: string, label: string, archivedAt: Date) {
  const start = `${label} (${dateInput(archivedAt)}`;
  const taken = new Set((await tx.unit.findMany({ where: { buildingId, label: { startsWith: start } }, select: { label: true } })).map((unit) => unit.label));
  let free = `${start})`;
  for (let count = 2; taken.has(free); count++) free = `${start}, ${count})`;
  return free;
}

export async function updateUnit(viewer: Viewer, unitId: string, input: { label: string; type: UnitType; floor: string | null }) {
  try {
    await db.$transaction(async (tx) => {
      const { buildingId } = await unitInOwnBuilding(tx, viewer, unitId);
      const archived = await tx.unit.findFirst({ where: { buildingId, label: input.label, archivedAt: { not: null } } });
      if (archived?.archivedAt) await tx.unit.update({ where: { id: archived.id }, data: { label: await archivedLabel(tx, buildingId, archived.label, archived.archivedAt) } });
      await tx.unit.update({ where: { id: unitId }, data: input });
    });
  } catch (error) {
    if (isUniqueError(error)) throw new DomainError("LABEL_TAKEN", "label", input.label);
    throw error;
  }
}

/**
 * Replaces the code of a unit, for example when it went to the wrong person. Only its owner knows the code and can do this.
 * Tenants and people who already asked to join stay. `code` is the one on the screen: an old page must not replace a newer code.
 */
export async function renewCode(viewer: Viewer, unitId: string, code: string) {
  assertRole(viewer, "OWNER");
  const mine = { id: unitId, ownerId: viewer.id, archivedAt: null };
  const { count } = await db.unit.updateMany({ where: { ...mine, joinCode: code }, data: { joinCode: newJoinCode() } });
  if (count) return;
  throw new DomainError((await db.unit.count({ where: mine })) ? "CODE_CHANGED" : "NOT_FOUND");
}

export async function archiveUnit(viewer: Viewer, unitId: string) {
  await db.$transaction(async (tx) => {
    await holdUnit(tx, unitId);
    const unit = await unitInOwnBuilding(tx, viewer, unitId);
    if (unit.ownerId !== viewer.id || (await tx.unit.count({ where: { id: unitId, ...inUse } }))) throw new DomainError("UNIT_IN_USE");
    await rejectWaiting(tx, viewer, { id: unitId });
    await tx.unit.update({ where: { id: unitId }, data: { archivedAt: new Date() } });
  });
}
