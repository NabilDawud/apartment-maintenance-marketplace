import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { db } from "@/server/db";
import { openRequests } from "@/server/queries/requests";
import { tenderDetails, tendersFor } from "@/server/queries/tenders";
import { ownProfile } from "@/server/queries/workers";
import { submitOffer, withdrawOffer } from "@/server/services/offers";
import { createBuilding, updateBuilding } from "@/server/services/properties";
import { reportAsOwner } from "@/server/services/requests";
import { awardOffer, changeTender, openTender } from "@/server/services/tenders";
import { reviewProfile, submitProfile } from "@/server/services/workers";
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

describe("a worker who changes only the areas", () => {
  const saved = (categoryId: string, ...areaIds: string[]) => ({ bio: "Ten years of plumbing", yearsOfExperience: 10, categoryIds: [categoryId], areaIds });
  const profileOf = async ({ id }: { id: string }) => {
    const { serviceAreas, ...profile } = await db.workerProfile.findUniqueOrThrow({ where: { id }, select: { status: true, currentRevision: true, approvedRevision: true, serviceAreas: true } });
    return { ...profile, areas: serviceAreas.map(({ areaId }) => areaId).sort() };
  };

  test("stays approved, and sees the open requests of the new area at once", async () => {
    const { owner, category, far, request } = await twoPlumbers();
    const boss = await person("SUPER_ADMIN");
    await openTender(owner, everyone(request.id));
    const tenderId = await tenderOf(request.id);
    expect(await sees(far, tenderId)).toEqual([false, false]);
    const both = [await region(), await region("ELSEWHERE")];
    expect(await submitProfile(far, saved(category.id, ...both))).toBe("areas");
    expect(await profileOf(far)).toEqual({ status: "APPROVED", currentRevision: 1, approvedRevision: 1, areas: [...both].sort() });
    expect(await sees(far, tenderId)).toEqual([true, true]);
    await submitOffer(far, tenderId, offer());
    // Nobody is asked to check anything, and the worker gets no notification for what was open before.
    expect(await db.workerSubmission.count({ where: { workerId: far.id } })).toBe(1);
    expect(await db.notification.count({ where: { recipientId: boss.id, resourceId: { startsWith: far.id } } })).toBe(0);
    expect(await told(far)).not.toContain("tenderInvitationReceived");
    expect(await submitProfile(far, saved(category.id, ...both))).toBe("unchanged");
  });

  test("can still change an open offer in an area they left, or take it back, and the owner can choose it", async () => {
    const { owner, category, far, request } = await twoPlumbers();
    await openTender(owner, everyone(request.id));
    const tenderId = await tenderOf(request.id);
    const elsewhere = await region("ELSEWHERE");
    await submitProfile(far, saved(category.id, await region(), elsewhere));
    await submitOffer(far, tenderId, offer());
    await submitProfile(far, saved(category.id, elsewhere));
    expect((await tendersFor(far)).sent.map(({ id }) => id)).toContain(tenderId);
    await submitOffer(far, tenderId, offer({ totalAgorot: 9_900 }));
    await withdrawOffer(far, tenderId);
    await submitOffer(far, tenderId, offer());
    const { id, version } = await db.offer.findFirstOrThrow({ where: { workerId: far.id, procurementId: tenderId } });
    await awardOffer(owner, id, version);
    expect(await told(far)).toContain("workOrderAwarded");
  });

  test("does not get past a check: another change with it is checked, and one that waits keeps waiting", async () => {
    const { category, far } = await twoPlumbers();
    const boss = await person("SUPER_ADMIN");
    const [here, elsewhere] = [await region(), await region("ELSEWHERE")];
    expect(await submitProfile(far, { ...saved(category.id, here), yearsOfExperience: 40 })).toBe("sent");
    expect(await profileOf(far)).toMatchObject({ status: "PENDING_REVIEW", currentRevision: 2, approvedRevision: 1 });
    expect(await submitProfile(far, { ...saved(category.id, here, elsewhere), yearsOfExperience: 40 })).toBe("areas");
    expect(await profileOf(far)).toEqual({ status: "PENDING_REVIEW", currentRevision: 2, approvedRevision: 1, areas: [here, elsewhere].sort() });
    // The administrator who reads this version can still decide about it.
    await reviewProfile(boss, far.id, 2, "CHANGES_REQUESTED", "Which licence?");
    // They asked for something, so whatever is sent next is an answer.
    expect(await submitProfile(far, { ...saved(category.id, here), yearsOfExperience: 40 })).toBe("sent");
    await refused(submitProfile(far, { ...saved(category.id, "gone"), yearsOfExperience: 40 }), "INVALID_CHOICE", "areaIds");
  });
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

describe("changing to the four areas of Gaza", () => {
  const steps = readFileSync("prisma/migrations/20261227030000_gaza_areas/migration.sql", "utf8").split(/;\n/).filter((step) => step.trim());
  const run = () => db.$transaction(steps.map((step) => db.$executeRawUnsafe(step)));
  const codeOf = async (id: string) => (await db.building.findUniqueOrThrow({ where: { id }, select: { region: { select: { code: true } } } })).region?.code;

  test("saved buildings in known places get their area, all others stay empty", async () => {
    const owner = await person("OWNER");
    const old = [await region("NORTH"), await region("CENTER"), await region("SOUTH"), null];
    const places: [string, string | undefined][] = [
      ["شمال غزة", "GAZA_1_NORTH"],
      ["بيت لاهيا - الشارع العام", "GAZA_1_NORTH"],
      ["Jabalia", "GAZA_1_NORTH"],
      ["غزة", "GAZA_2_CITY"],
      ["مدينة غزه، الرمال", "GAZA_2_CITY"],
      ["GAZA City centre", "GAZA_2_CITY"],
      ["دير البلح", "GAZA_3_CENTRAL"],
      ["غزة - النصيرات", "GAZA_3_CENTRAL"],
      ["المحافظة الوسطى", "GAZA_3_CENTRAL"],
      ["خانيونس", "GAZA_4_SOUTH"],
      ["جنوب غزة", "GAZA_4_SOUTH"],
      ["Rafah", "GAZA_4_SOUTH"],
      // Unclear, between two of them, or somewhere else.
      ["قطاع غزة", undefined],
      ["وسط غزة", undefined],
      ["بين رفح ودير البلح", undefined],
      ["رام الله", undefined],
    ];
    const saved = [];
    for (const [index, [area, code]] of places.entries())
      saved.push([(await db.building.create({ data: { ownerId: owner.id, name: area, address: "1", area, regionId: old[index % old.length], joinCode: `${owner.id}-${index}` } })).id, area, code] as const);
    // What an owner chose from the new list stays, also when this runs again.
    const chosen = await db.building.create({ data: { ownerId: owner.id, name: "Chosen", address: "1", area: "غزة", regionId: await region(), joinCode: `${owner.id}-chosen` } });
    await run();
    await run();
    for (const [id, area, code] of saved) expect(await codeOf(id), area).toBe(code);
    expect(await codeOf(chosen.id)).toBe("TEST");
  });

  test("workers who had one of the old areas get all four, stay approved, and see only the new ones", async () => {
    const { category, plumber } = await repair("reported");
    const north = await region("NORTH");
    // The test above has switched it off.
    await db.serviceArea.update({ where: { id: north }, data: { isActive: true } });
    const before = await worker(category.id, "From before", true, north);
    await db.workerServiceArea.create({ data: { workerId: before.id, areaId: await region("SOUTH") } });
    await run();
    const { profile, areas } = await ownProfile(before);
    const gaza = areas.filter(({ nameEn }) => ["North Gaza", "Gaza City", "Central Gaza", "South Gaza"].includes(nameEn));
    expect(gaza.map(({ nameAr }) => nameAr)).toEqual(["شمال غزة", "غزة", "الوسطى", "الجنوب"]);
    expect(profile!.status).toBe("APPROVED");
    expect(profile!.serviceAreas.map(({ areaId }) => areaId).sort()).toEqual(gaza.map(({ id }) => id).sort());
    expect(await db.serviceArea.count({ where: { code: { in: ["NORTH", "CENTER", "SOUTH"] }, isActive: true } })).toBe(0);
    // Everybody else keeps what they chose.
    expect(await db.workerServiceArea.findMany({ where: { workerId: plumber.id }, select: { areaId: true } })).toEqual([{ areaId: await region() }]);
  });
});
