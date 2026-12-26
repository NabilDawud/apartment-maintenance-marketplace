import { randomUUID } from "node:crypto";
import type { Role } from "@prisma/client";
import { expect } from "vitest";
import type { ErrorCode } from "@/domain/errors";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { askToJoin, decideMembership } from "@/server/services/memberships";
import { submitOffer, type OfferInput } from "@/server/services/offers";
import { createBuilding } from "@/server/services/properties";
import { createRequest } from "@/server/services/requests";
import { awardOffer, openTender } from "@/server/services/tenders";
import { startWork, finishWork } from "@/server/services/work";
import { reviewProfile, submitProfile } from "@/server/services/workers";

const days = (count: number) => new Date(Date.now() + count * 86_400_000);
export { days };

export async function person(role: Role, name: string = role.toLowerCase()): Promise<Viewer> {
  const user = await db.user.create({ data: { name, role, email: `${randomUUID()}@example.test` } });
  return { id: user.id, name, email: user.email, role };
}

/** The area where the buildings of the tests are, and where their workers work. */
export async function region(code = "TEST") {
  await db.serviceArea.createMany({ data: [{ code, nameAr: "رام الله", nameEn: "Ramallah" }], skipDuplicates: true });
  return (await db.serviceArea.findUniqueOrThrow({ where: { code } })).id;
}

/** Every world has its own trade, so tenders open to everyone stay inside it. */
export async function trade() {
  const code = `T${randomUUID().slice(0, 8)}`;
  return db.serviceCategory.create({ data: { code, nameAr: "سباكة", nameEn: "Plumbing" } });
}

export async function worker(categoryId: string, name = "worker", approved = true, areaId?: string) {
  const viewer = await person("WORKER", name);
  await submitProfile(viewer, { bio: "Ten years of plumbing", yearsOfExperience: 10, categoryIds: [categoryId], areaIds: [areaId ?? (await region())] });
  if (approved) await reviewProfile(await person("SUPER_ADMIN"), viewer.id, 1, "APPROVED", null);
  return viewer;
}

/** Approved workers without the steps of a real one, because it is about their number. */
export async function manyWorkers(categoryId: string, names: string[]) {
  const areaId = await region();
  const ids = names.map(() => randomUUID());
  await db.user.createMany({ data: ids.map((id, index) => ({ id, name: names[index], role: "WORKER", email: `${id}@example.test` })) });
  await db.workerProfile.createMany({ data: ids.map((id) => ({ id, status: "APPROVED" })) });
  await db.workerCategory.createMany({ data: ids.map((workerId) => ({ workerId, categoryId, yearsOfExperience: 3 })) });
  await db.workerServiceArea.createMany({ data: ids.map((workerId) => ({ workerId, areaId })) });
  return ids;
}

export async function home() {
  const owner = await person("OWNER", "Owner");
  const tenant = await person("TENANT", "Tenant");
  const building = await createBuilding(
    owner,
    { name: "Olive Tower", address: "12 Jaffa Street", area: "Ramallah", regionId: await region(), canManageUnitRequests: false },
    { labels: ["1", "2"], type: "APARTMENT", floor: "1" },
  );
  const [unit, secondUnit] = await db.unit.findMany({ where: { buildingId: building.id }, orderBy: { label: "asc" } });
  await joinUnit(owner, tenant, unit);
  const tenancy = await db.tenancy.findFirstOrThrow({ where: { tenantId: tenant.id, unitId: unit.id } });
  return { owner, tenant, building, unit, secondUnit, tenancy };
}

export async function joinUnit(owner: Viewer, tenant: Viewer, unit: { id: string; joinCode: string }) {
  await askToJoin(tenant, unit.joinCode);
  const request = await db.membershipRequest.findFirstOrThrow({ where: { tenantId: tenant.id, unitId: unit.id, state: "PENDING" } });
  await decideMembership(owner, request.id, "APPROVED");
}

export const offer = (over: Partial<OfferInput> = {}): OfferInput => ({
  totalAgorot: 15_050,
  scope: "Replace the trap and test for leaks",
  assumptions: null,
  duration: "2 hours",
  proposedDate: days(2),
  validUntil: days(7),
  ...over,
});

type Stage = "reported" | "offers" | "offered" | "chosen" | "working" | "finished";

/** A home with one request, brought to the given stage the way people would do it. */
export async function repair(stage: Stage = "reported") {
  const place = await home();
  const category = await trade();
  const plumber = await worker(category.id, "Plumber");
  const request = await createRequest(place.tenant, {
    tenancyId: place.tenancy.id,
    categoryId: category.id,
    title: "Leak under the sink",
    description: "Water drips under the kitchen sink",
    urgency: "URGENT",
  });
  const world = { ...place, category, plumber, request, tenderId: "", offerId: "" };
  const order: Stage[] = ["reported", "offers", "offered", "chosen", "working", "finished"];
  const reached = (wanted: Stage) => order.indexOf(stage) >= order.indexOf(wanted);
  if (reached("offers")) {
    await openTender(world.owner, { requestId: request.id, mode: "INVITED", workerIds: [plumber.id], title: "Leak under the sink", brief: "Kitchen sink leak", deadline: days(3) });
    world.tenderId = (await db.procurement.findFirstOrThrow({ where: { requestId: request.id } })).id;
  }
  if (reached("offered")) {
    await submitOffer(plumber, world.tenderId, offer());
    world.offerId = (await db.offer.findFirstOrThrow({ where: { procurementId: world.tenderId } })).id;
  }
  if (reached("chosen")) await awardOffer(world.owner, world.offerId, 1);
  if (reached("working")) await startWork(plumber, request.id);
  if (reached("finished")) await finishWork(plumber, request.id, "Trap replaced");
  return world;
}

/** The job of the worker who has it now. */
export const jobOf = (requestId: string) => db.workOrder.findFirst({ where: { requestId, endedAt: null } });

export async function statusOf(requestId: string) {
  return (await db.maintenanceRequest.findUniqueOrThrow({ where: { id: requestId } })).status;
}

/** The notification keys a person received, oldest first. */
export async function told(viewer: Viewer) {
  const rows = await db.notification.findMany({ where: { recipientId: viewer.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return rows.map((row) => row.messageKey);
}

export async function refused(action: Promise<unknown>, code: ErrorCode, field?: string) {
  await expect(action).rejects.toMatchObject({ name: "DomainError", code, ...(field ? { field } : {}) });
}
