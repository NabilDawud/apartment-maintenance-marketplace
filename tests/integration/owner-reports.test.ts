import { describe, expect, test } from "vitest";
import type { Place } from "@/domain/places";
import { placeValue } from "@/domain/places";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { buildingDetails, ownerBuildings, placesToReport, placeToFilter } from "@/server/queries/properties";
import { finishedRequests, openRequests, reportedBefore, requestDetails } from "@/server/queries/requests";
import { tenderDetails, tendersFor } from "@/server/queries/tenders";
import { askToJoin, decideOwnership, endTenancy } from "@/server/services/memberships";
import { sendOfferMessage, submitOffer } from "@/server/services/offers";
import { suspendWorker, switchOff } from "@/server/services/people";
import { archiveBuilding, archiveUnit } from "@/server/services/properties";
import { addComment, cancelRequest, closeRequest, createRequest, rejectRequest, reportAsOwner } from "@/server/services/requests";
import { awardOffer, changeTender, closeTender, openTender } from "@/server/services/tenders";
import { confirmWork, finishWork, giveBackJob, rateWorker, sendBackWork, startWork, takeBackJob } from "@/server/services/work";
import { days, home, joinUnit, offer, person, refused, repair, statusOf, told, trade, worker } from "./world";

const text = (value: unknown) => JSON.stringify(value);

async function village() {
  const place = await home();
  const category = await trade();
  return { ...place, category, plumber: await worker(category.id, "Plumber") };
}
type Village = Awaited<ReturnType<typeof village>>;

const report = (owner: Viewer, place: Place, categoryId: string, title = "Broken lamp") =>
  reportAsOwner(owner, { place, categoryId, title, description: "The SECRET light on the stairs is out", urgency: "NORMAL" });

async function choose({ owner, plumber }: Pick<Village, "owner" | "plumber">, requestId: string) {
  await openTender(owner, { requestId, mode: "INVITED", workerIds: [plumber.id], title: "Leak", brief: "One lamp", deadline: days(3) });
  const { id: tenderId } = await db.procurement.findFirstOrThrow({ where: { requestId, state: "OPEN" } });
  await submitOffer(plumber, tenderId, offer());
  await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { procurementId: tenderId } })).id, 1);
  return tenderId;
}

/** Somebody else owns the second unit now. */
async function landlordOf({ owner, secondUnit }: Pick<Village, "owner" | "secondUnit">) {
  const landlord = await person("OWNER", "Landlord");
  await askToJoin(landlord, secondUnit.joinCode);
  await decideOwnership(owner, (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id } })).id, "APPROVED");
  return landlord;
}

describe("an owner reports a problem in a unit where nobody lives", () => {
  test("it is their request, and nobody has to be told", async () => {
    const { owner, tenant, secondUnit, building, category } = await village();
    const { id } = await report(owner, { unitId: secondUnit.id }, category.id);
    expect(await openRequests(owner)).toMatchObject([{ id, step: "findWorker", mine: true, unit: { label: "2" }, building: { name: "Olive Tower" }, tenantName: null }]);
    const seen = await requestDetails(owner, id);
    expect(seen).toMatchObject({
      tenant: "none",
      ownerName: "Owner",
      building: { id: building.id, address: "12 Jaffa Street" },
      feed: [{ action: "REPORTED", author: "Owner" }],
      can: { findWorker: true, cancel: true, reject: false },
    });
    for (const viewer of [owner, tenant]) expect(await told(viewer)).not.toContain("ownerReportedProblem");
    expect(await openRequests(tenant)).toEqual([]);
    await refused(rejectRequest(owner, id, "Not mine"), "NOT_ALLOWED");
    await refused(cancelRequest(owner, id, null), "REASON_REQUIRED", "reason");
    await cancelRequest(owner, id, "Fixed it myself");
    expect(await statusOf(id)).toBe("CANCELLED");
  });

  test("the owner checks the repair, sends it back, and closes the request", async () => {
    const world = await village();
    const { owner, plumber, secondUnit, category } = world;
    const { id } = await report(owner, { unitId: secondUnit.id }, category.id);
    await choose(world, id);
    await startWork(plumber, id);
    await refused(sendBackWork(owner, id, "Too early"), "REQUEST_CHANGED");
    expect(await finishWork(plumber, id, null)).toBe("owner");
    expect(await told(owner)).toContain("workCompletionReady");
    expect(await openRequests(owner)).toMatchObject([{ step: "ownerChecks", mine: true }]);
    expect(await openRequests(plumber)).toMatchObject([{ step: "ownerChecks", mine: false }]);
    expect((await requestDetails(owner, id))?.can).toMatchObject({ confirm: false, sendBack: true, close: true });

    await sendBackWork(owner, id, "It still flickers");
    expect(await statusOf(id)).toBe("IN_PROGRESS");
    expect(await told(plumber)).toContain("workSentBackByOwner");
    expect(await told(owner)).not.toContain("workSentBackByOwner");
    expect((await requestDetails(plumber, id))?.feed.at(-1)).toMatchObject({ action: "WORK_SENT_BACK", reason: "It still flickers" });

    await finishWork(plumber, id, null);
    await closeRequest(owner, id);
    expect(await statusOf(id)).toBe("CLOSED");
    expect(await told(plumber)).toContain("requestClosed");
    await rateWorker(owner, id, 5, null);
    expect(await told(plumber)).toContain("ownerFeedbackReceived");
  });

  test("the job can also end early", async () => {
    const world = await village();
    const { owner, plumber, secondUnit, category } = world;
    const { id } = await report(owner, { unitId: secondUnit.id }, category.id);
    await choose(world, id);
    await takeBackJob(owner, id, "Nobody came");
    await choose(world, id);
    await giveBackJob(plumber, id, "I am ill");
    expect(await told(owner)).toContain("jobGivenBack");
    expect(await statusOf(id)).toBe("PROCUREMENT");
  });

  test("somebody who moves in later does not see it, but learns that it was reported", async () => {
    const { owner, secondUnit, category } = await village();
    const { id } = await report(owner, { unitId: secondUnit.id }, category.id);
    const next = await person("TENANT", "Next");
    await joinUnit(owner, next, secondUnit);
    const { id: place } = await db.tenancy.findFirstOrThrow({ where: { tenantId: next.id } });
    expect(await reportedBefore(next)).toEqual([{ place, categoryId: category.id }]);
    expect(await requestDetails(next, id)).toBeNull();
    expect(await openRequests(owner)).toMatchObject([{ id, tenantName: null }]);
    await refused(archiveUnit(owner, secondUnit.id), "UNIT_IN_USE");
  });
});

describe("an owner reports a problem in the shared parts of a building", () => {
  test("only the owner of the building does that, and sees it", async () => {
    const world = await village();
    const { owner, tenant, building, category } = world;
    const landlord = await landlordOf(world);
    await db.building.update({ where: { id: building.id }, data: { canManageUnitRequests: true } });
    const { id } = await report(owner, { buildingId: building.id }, category.id);
    expect(await openRequests(owner)).toMatchObject([{ id, unit: null, building: { id: building.id, name: "Olive Tower" }, mine: true }]);
    expect(await requestDetails(owner, id)).toMatchObject({ unit: null, tenant: "none", ownerName: "Owner", building: { address: "12 Jaffa Street" } });
    for (const viewer of [landlord, tenant, await person("OWNER")]) {
      expect(await openRequests(viewer)).toEqual([]);
      expect(await requestDetails(viewer, id)).toBeNull();
      await refused(cancelRequest(viewer, id, "No"), "NOT_FOUND");
    }
    await refused(report(landlord, { buildingId: building.id }, category.id), "INVALID_CHOICE", "place");
  });

  test("workers see the problem and the area, and the chosen one gets the address and the owner's name", async () => {
    const world = await village();
    const { owner, plumber, building, category } = world;
    const { id } = await report(owner, { buildingId: building.id }, category.id);
    await openTender(owner, { requestId: id, mode: "PUBLIC", workerIds: [], title: "Broken lamp", brief: "One lamp", deadline: null });
    const { id: tenderId } = await db.procurement.findFirstOrThrow({ where: { requestId: id } });
    const before = text([await tendersFor(plumber), await tenderDetails(plumber, tenderId)]);
    expect(before).toContain("Broken lamp");
    expect(before).toContain("Ramallah");
    for (const secret of ["Olive Tower", "12 Jaffa Street", owner.email, "Owner", "SECRET", id]) expect(before).not.toContain(secret);

    await submitOffer(plumber, tenderId, offer());
    expect(await told(owner)).toContain("workerOfferSubmitted");
    await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { procurementId: tenderId } })).id, 1);
    expect(await requestDetails(plumber, id)).toMatchObject({ unit: null, tenantName: null, ownerName: "Owner", building: { name: "Olive Tower", address: "12 Jaffa Street" } });
    expect(await db.workOrder.findFirstOrThrow({ where: { requestId: id } })).toMatchObject({ locationSnapshot: "Olive Tower، 12 Jaffa Street، Ramallah" });

    // What administrators decide about the worker reaches the owner of the building.
    const admin = await person("SUPER_ADMIN");
    await suspendWorker(admin, plumber.id, "Complaints");
    expect(await told(owner)).toContain("jobWorkerSuspended");
    expect(await openRequests(admin)).toMatchObject(expect.arrayContaining([expect.objectContaining({ id, unit: null })]));
  });

  test("the owner can write to a worker, ask others and stop, as with every request", async () => {
    const { owner, plumber, building, category } = await village();
    const second = await worker(category.id, "Second");
    const { id } = await report(owner, { buildingId: building.id }, category.id);
    await openTender(owner, { requestId: id, mode: "INVITED", workerIds: [plumber.id], title: "Leak", brief: "One lamp", deadline: null });
    const { id: tenderId } = await db.procurement.findFirstOrThrow({ where: { requestId: id } });
    await submitOffer(plumber, tenderId, offer());
    const { id: offerId } = await db.offer.findFirstOrThrow({ where: { procurementId: tenderId } });
    await sendOfferMessage(owner, offerId, "Do you bring a ladder?");
    await sendOfferMessage(plumber, offerId, "Yes");
    expect(await told(owner)).toContain("offerMessageReceived");
    const stranger = await person("OWNER");
    await refused(sendOfferMessage(stranger, offerId, "Hello"), "NOT_FOUND");
    await refused(changeTender(stranger, tenderId, { workerIds: [], openToAll: true, deadline: null }), "NOT_FOUND");
    await refused(awardOffer(stranger, offerId, 1), "NOT_FOUND");
    await changeTender(owner, tenderId, { workerIds: [second.id], openToAll: false, deadline: null });
    expect(await told(second)).toContain("tenderInvitationReceived");
    await closeTender(owner, tenderId);
    expect(await openRequests(owner)).toMatchObject([{ step: "findWorker" }]);
  });

  test("the drawing, the page of the building and the list show it", async () => {
    const world = await village();
    const { owner, building, unit, category } = world;
    const dark = { light: "dark", count: 0 };
    expect((await ownerBuildings(owner)).buildings).toMatchObject([{ shared: dark }]);
    const { id } = await report(owner, { buildingId: building.id }, category.id);
    const lit = { light: "lit", count: 1, href: `/requests/${id}` };
    expect((await ownerBuildings(owner)).buildings).toMatchObject([{ shared: lit, units: [{ light: "dark" }, { light: "dark" }] }]);
    expect(await buildingDetails(owner, building.id)).toMatchObject({ shared: lit });
    await choose(world, id);
    expect(await buildingDetails(owner, building.id)).toMatchObject({ shared: { light: "busy" } });
    await report(owner, { buildingId: building.id }, category.id);
    expect(await buildingDetails(owner, building.id)).toMatchObject({ shared: { light: "lit", count: 2, href: `/requests?building=${building.id}` } });

    await report(owner, { unitId: unit.id }, category.id);
    const filter = await placeToFilter(owner, { building: building.id });
    expect(filter).toMatchObject({ place: { buildingId: building.id }, unit: null, building: { name: "Olive Tower" } });
    expect(await openRequests(owner, filter!.place)).toHaveLength(2);
    expect((await finishedRequests(owner, 1, filter!.place)).rows).toEqual([]);
    expect(await openRequests(owner, { unitId: unit.id })).toHaveLength(1);
    expect(await placeToFilter(await person("OWNER"), { building: building.id })).toBeNull();
    expect(await placeToFilter(world.tenant, { building: building.id })).toBeNull();
  });

  test("the building can't be archived before it is finished", async () => {
    const { owner, building, category, tenancy } = await village();
    const { id } = await report(owner, { buildingId: building.id }, category.id);
    await endTenancy(owner, tenancy.id);
    await refused(archiveBuilding(owner, building.id), "BUILDING_IN_USE");
    await cancelRequest(owner, id, "Done");
    await archiveBuilding(owner, building.id);
    await refused(report(owner, { buildingId: building.id }, category.id), "INVALID_CHOICE", "place");
  });
});

describe("an owner reports a problem where a tenant lives", () => {
  test("the tenant is told, sees it and confirms the repair, but it is not theirs to cancel", async () => {
    const world = await village();
    const { owner, tenant, plumber, unit, category } = world;
    const { id } = await report(owner, { unitId: unit.id }, category.id);
    expect(await told(tenant)).toContain("ownerReportedProblem");
    expect(await requestDetails(tenant, id)).toMatchObject({ tenant: "here", feed: [{ action: "REPORTED", author: "Owner" }], can: { cancel: false } });
    await refused(cancelRequest(tenant, id, null), "NOT_ALLOWED");
    expect((await requestDetails(owner, id))?.can).toMatchObject({ reject: false, cancel: true });
    await choose(world, id);
    await startWork(plumber, id);
    expect(await finishWork(plumber, id, null)).toBe("tenant");
    expect((await requestDetails(owner, id))?.can).toMatchObject({ sendBack: false, close: false });
    await refused(sendBackWork(owner, id, "Not good"), "NOT_ALLOWED");
    await refused(closeRequest(owner, id), "TOO_EARLY");
    expect((await requestDetails(tenant, id))?.can).toMatchObject({ confirm: true, sendBack: true });
    await confirmWork(tenant, id);
    await closeRequest(owner, id);
    expect(await statusOf(id)).toBe("CLOSED");
  });

  test("a tenant can still cancel, and an owner reject, what the tenant reported", async () => {
    const { owner, tenant, request } = await repair();
    expect((await requestDetails(tenant, request.id))?.can.cancel).toBe(true);
    expect((await requestDetails(owner, request.id))?.can.reject).toBe(true);
    await cancelRequest(tenant, request.id, null);
  });

  test("of several tenants, the one who has lived there longest is asked", async () => {
    const { owner, tenant, unit, category } = await village();
    const flatmate = await person("TENANT", "Flatmate");
    await joinUnit(owner, flatmate, unit);
    await db.tenancy.updateMany({ where: { tenantId: flatmate.id }, data: { startedAt: days(-900) } });
    const { id } = await report(owner, { unitId: unit.id }, category.id);
    expect((await requestDetails(owner, id))?.tenantName).toBe("Flatmate");
    expect(await openRequests(tenant)).toEqual([]);
  });

  test("a tenant whose account is switched off is not asked", async () => {
    const { owner, tenant, unit, category } = await village();
    await switchOff(await person("SUPER_ADMIN"), tenant.id, "Threats");
    const { id } = await report(owner, { unitId: unit.id }, category.id);
    expect((await requestDetails(owner, id))?.tenant).toBe("none");
  });
});

test("when the tenant has moved out, the owner can send the work back too", async () => {
  const { owner, tenant, tenancy, plumber, request } = await repair("finished");
  await refused(sendBackWork(owner, request.id, "It drips"), "NOT_ALLOWED");
  await endTenancy(tenant, tenancy.id);
  expect((await requestDetails(owner, request.id))?.can).toMatchObject({ sendBack: true, close: true });
  await sendBackWork(owner, request.id, "It drips");
  expect(await statusOf(request.id)).toBe("IN_PROGRESS");
  expect(await told(plumber)).toContain("workSentBackByOwner");
  expect(await told(tenant)).toContain("workSentBackByOwner");
});

describe("where an owner can report a problem", () => {
  test("their buildings with the shared parts, and the units whose requests they handle", async () => {
    const world = await village();
    const { owner, building, unit, secondUnit, category, tenant, plumber } = world;
    const landlord = await landlordOf(world);
    const olive = { id: building.id, name: "Olive Tower" };
    expect(await placesToReport(owner)).toMatchObject([{ building: olive, shared: true, units: [{ id: unit.id, label: "1" }] }]);
    expect(await placesToReport(landlord)).toMatchObject([{ building: olive, shared: false, units: [{ id: secondUnit.id, label: "2" }] }]);
    await refused(report(owner, { unitId: secondUnit.id }, category.id), "INVALID_CHOICE", "place");
    await refused(report(landlord, { unitId: unit.id }, category.id), "INVALID_CHOICE", "place");

    await db.building.update({ where: { id: building.id }, data: { canManageUnitRequests: true } });
    expect((await placesToReport(owner))[0].units).toHaveLength(2);
    const { id } = await report(owner, { unitId: secondUnit.id }, category.id);
    // Two people handle this request, and the other one has to know.
    expect(await told(landlord)).toContain("ownerReportedProblem");
    expect(await told(owner)).not.toContain("ownerReportedProblem");
    expect(await openRequests(landlord)).toMatchObject([{ id, mine: true }]);

    for (const viewer of [tenant, plumber]) {
      await refused(report(viewer, { unitId: unit.id }, category.id), "NOT_ALLOWED");
      await refused(placesToReport(viewer), "NOT_ALLOWED");
    }
    await refused(createRequest(owner, { tenancyId: world.tenancy.id, categoryId: category.id, title: "Door", description: "It squeaks", urgency: "NORMAL" }), "NOT_ALLOWED");
  });

  test("not in archived units, and only with a trade that exists", async () => {
    const { owner, secondUnit, category } = await village();
    await refused(report(owner, { unitId: secondUnit.id }, "nothing"), "INVALID_CHOICE", "categoryId");
    await archiveUnit(owner, secondUnit.id);
    expect((await placesToReport(owner))[0].units).toHaveLength(1);
    await refused(report(owner, { unitId: secondUnit.id }, category.id), "INVALID_CHOICE", "place");
  });

  test("the form knows what is already open there, and the request names it", async () => {
    const { owner, building, secondUnit, category, request } = await repair();
    const first = await report(owner, { buildingId: building.id }, category.id, "Dark stairs");
    const known = async () => (await reportedBefore(owner)).map(({ place }) => place).sort();
    expect(await known()).toEqual([placeValue({ buildingId: building.id }), placeValue({ unitId: request.unitId! })].sort());
    const second = await report(owner, { buildingId: building.id }, category.id);
    await report(owner, { unitId: secondUnit.id }, category.id);
    expect(await known()).toHaveLength(3);
    expect((await requestDetails(owner, second.id))?.alsoOpen).toEqual([{ id: first.id, title: "Dark stairs" }]);
  });
});

describe("comments on a request without a tenant", () => {
  test("stay with the owner until a worker is chosen, and then reach the worker", async () => {
    const world = await village();
    const { owner, plumber, building, category } = world;
    const { id } = await report(owner, { buildingId: building.id }, category.id);
    await addComment(owner, id, "EARLY: not more than 200", "JOB_PARTICIPANTS");
    await choose(world, id);
    expect((await requestDetails(owner, id))?.can).toMatchObject({ comment: true, choosePrivacy: false });
    await addComment(owner, id, "The key is at the bakery", "JOB_PARTICIPANTS");
    expect(await told(plumber)).toContain("commentAdded");
    await addComment(plumber, id, "Thank you", "JOB_PARTICIPANTS");
    expect(await told(owner)).toContain("commentAdded");
    const seen = text((await requestDetails(plumber, id))?.feed);
    expect(seen).toContain("bakery");
    expect(seen).not.toContain("EARLY");
  });
});

test("the database accepts one place for each request, and a tenant only in a unit", async () => {
  const { owner, tenant, tenancy, unit, building, category } = await village();
  const save = (place: object) => db.maintenanceRequest.create({ data: { createdById: owner.id, categoryId: category.id, title: "Door", description: "It squeaks", urgency: "NORMAL", ...place } });
  await expect(save({})).rejects.toThrow("one_place");
  await expect(save({ unitId: unit.id, buildingId: building.id })).rejects.toThrow("one_place");
  await expect(save({ buildingId: building.id, tenantId: tenant.id, tenancyId: tenancy.id })).rejects.toThrow("tenant_in_unit");
  await expect(save({ unitId: unit.id, tenantId: tenant.id })).rejects.toThrow("tenant_in_unit");
});
