import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { db } from "@/server/db";
import { openRequests } from "@/server/queries/requests";
import { tenderDetails, tendersFor } from "@/server/queries/tenders";
import { submitOffer } from "@/server/services/offers";
import { createBuilding, updateBuilding } from "@/server/services/properties";
import { reportAsOwner } from "@/server/services/requests";
import { changeTender, openTender } from "@/server/services/tenders";
import { offer, person, refused, region, repair, told, worker } from "./world";

const everyone = (requestId: string) => ({ requestId, mode: "PUBLIC" as const, workerIds: [], title: "Leak", brief: "Kitchen sink leak", deadline: null });
const tenderOf = async (requestId: string) => (await db.procurement.findFirstOrThrow({ where: { requestId }, orderBy: { roundNumber: "desc" } })).id;
const sees = async (viewer: Awaited<ReturnType<typeof person>>, tenderId: string) => [(await tendersFor(viewer)).fresh.some(({ id }) => id === tenderId), Boolean(await tenderDetails(viewer, tenderId))];

/** A reported problem, with a plumber who works in the area of the building and one who works somewhere else. */
async function twoPlumbers() {
  const world = await repair("reported");
  return { ...world, far: await worker(world.category.id, "Far away", true, await region("ELSEWHERE")) };
}

test("asking everyone reaches only the workers of the area", async () => {
  const { owner, plumber, far, request } = await twoPlumbers();
  await openTender(owner, everyone(request.id));
  const tenderId = await tenderOf(request.id);
  expect(await told(plumber)).toContain("tenderInvitationReceived");
  expect(await told(far)).not.toContain("tenderInvitationReceived");
  expect([await sees(plumber, tenderId), await sees(far, tenderId)]).toEqual([[true, true], [false, false]]);
  await refused(submitOffer(far, tenderId, offer()), "NOT_FOUND");
});

test("workers of the area who are approved later see it too, others don't", async () => {
  const { owner, category, request } = await twoPlumbers();
  await openTender(owner, everyone(request.id));
  const tenderId = await tenderOf(request.id);
  expect(await sees(await worker(category.id, "New"), tenderId)).toEqual([true, true]);
  expect(await sees(await worker(category.id, "New and far", true, await region("ELSEWHERE")), tenderId)).toEqual([false, false]);
});

test("an owner can still choose somebody from another area", async () => {
  const { owner, plumber, far, request } = await twoPlumbers();
  await openTender(owner, { ...everyone(request.id), mode: "INVITED", workerIds: [far.id] });
  const tenderId = await tenderOf(request.id);
  expect(await sees(far, tenderId)).toEqual([true, true]);
  // Opening it to everyone later adds only the workers of the area. Who was asked before stays asked.
  await changeTender(owner, tenderId, { workerIds: [], openToAll: true, deadline: null });
  expect((await db.tenderInvitation.findMany({ where: { procurementId: tenderId } })).map(({ workerId }) => workerId).sort()).toEqual([far.id, plumber.id].sort());
  await submitOffer(far, tenderId, offer());
});

test("a building without an area asks everyone in the trade, as before", async () => {
  const { owner, plumber, far, building, request } = await twoPlumbers();
  await db.building.update({ where: { id: building.id }, data: { regionId: null } });
  await openTender(owner, everyone(request.id));
  const tenderId = await tenderOf(request.id);
  for (const viewer of [plumber, far]) {
    expect(await told(viewer)).toContain("tenderInvitationReceived");
    expect(await sees(viewer, tenderId)).toEqual([true, true]);
  }
});

test("it also counts for the shared parts of a building", async () => {
  const { owner, plumber, far, building, category } = await twoPlumbers();
  const { id } = await reportAsOwner(owner, { place: { buildingId: building.id }, categoryId: category.id, title: "Wet stairs", description: "Water on the stairs", urgency: "NORMAL" });
  await openTender(owner, everyone(id));
  const tenderId = await tenderOf(id);
  expect([await sees(plumber, tenderId), await sees(far, tenderId)]).toEqual([[true, true], [false, false]]);
});

test("the owner hears when nobody in the area can send an offer", async () => {
  const { owner, plumber, category, request } = await twoPlumbers();
  await db.user.update({ where: { id: plumber.id }, data: { isActive: false } });
  await openTender(owner, everyone(request.id));
  expect(await openRequests(owner)).toMatchObject([{ step: "noWorkers" }]);
  await worker(category.id, "Approved later");
  expect(await openRequests(owner)).toMatchObject([{ step: "sendOffers" }]);
});

test("the area of a building has to be one from the list", async () => {
  const owner = await person("OWNER");
  const details = { name: "Cedar House", address: "1 Main Street", area: "Nablus", canManageUnitRequests: false };
  const old = await region("CLOSED");
  await db.serviceArea.update({ where: { id: old }, data: { isActive: false } });
  for (const regionId of ["nothing", old]) await refused(createBuilding(owner, { ...details, regionId }, null), "INVALID_CHOICE", "regionId");
  const building = await createBuilding(owner, { ...details, regionId: await region() }, null);
  await refused(updateBuilding(owner, building.id, { ...details, regionId: "nothing" }), "INVALID_CHOICE", "regionId");
  await updateBuilding(owner, building.id, { ...details, regionId: await region("ELSEWHERE") });
  expect((await db.building.findUniqueOrThrow({ where: { id: building.id } })).regionId).toBe(await region("ELSEWHERE"));
});

test("saved buildings in well-known cities get their area, all others stay empty", async () => {
  const codes = { [await region("NORTH")]: "NORTH", [await region("CENTER")]: "CENTER", [await region("SOUTH")]: "SOUTH" };
  const owner = await person("OWNER");
  const save = async (area: string, regionId: string | null = null) =>
    (await db.building.create({ data: { ownerId: owner.id, name: area, address: "1", area, regionId, joinCode: `${owner.id}-${area}-${regionId}` } })).id;
  const saved: [string, string | undefined][] = [
    [await save("NABLUS, old city"), "NORTH"],
    [await save("رام الله والبيرة"), "CENTER"],
    [await save("مدينة الخليل"), "SOUTH"],
    // Between two of them, and unknown.
    [await save("Between Hebron and Jenin"), undefined],
    [await save("City centre"), undefined],
    // What an owner chose stays.
    [await save("Jenin", await region("SOUTH")), "SOUTH"],
  ];
  await db.$executeRawUnsafe(readFileSync("prisma/migrations/20261227010000_regions_of_saved_buildings/migration.sql", "utf8"));
  for (const [id, code] of saved) {
    const { regionId, area } = await db.building.findUniqueOrThrow({ where: { id } });
    expect(codes[regionId ?? ""], area).toBe(code);
  }
});
