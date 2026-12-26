import { expect, test } from "vitest";
import { db } from "@/server/db";
import { requestDetails } from "@/server/queries/requests";
import { workerPage } from "@/server/queries/workers";
import { askToJoin, decideOwnership } from "@/server/services/memberships";
import { closeRequest, createRequest, rejectRequest } from "@/server/services/requests";
import { awardOffer, closeTender, openTender } from "@/server/services/tenders";
import { confirmWork, finishWork, rateWorker, startWork } from "@/server/services/work";
import { submitOffer } from "@/server/services/offers";
import { offer, person, refused, repair, told } from "./world";

/** The unit belongs to somebody else, and the owner of the building handles its requests too. */
async function shared() {
  const world = await repair("reported");
  const landlord = await person("OWNER", "Unit owner");
  await askToJoin(landlord, world.unit.joinCode);
  await decideOwnership(world.owner, (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id } })).id, "APPROVED");
  await db.building.update({ where: { id: world.building.id }, data: { canManageUnitRequests: true } });
  const ask = async (asker = world.owner) => {
    await openTender(asker, { requestId: world.request.id, mode: "INVITED", workerIds: [world.plumber.id], title: "Leak in a kitchen", brief: "Kitchen sink leak", deadline: null });
    return (await db.procurement.findFirstOrThrow({ where: { requestId: world.request.id, state: "OPEN" } })).id;
  };
  return { ...world, landlord, ask };
}

const decisions = async (viewer: { id: string }) =>
  (await db.notification.findMany({ where: { recipientId: viewer.id, messageKey: "otherOwnerDecided" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })).map(({ parameters }) => parameters);

test("each owner is told what the other one decided, and by whom, but not what they did themselves", async () => {
  const { owner, landlord, tenant, plumber, request, ask } = await shared();
  const about = { requestId: request.id, requestTitle: "Leak under the sink" };

  await closeTender(landlord, await ask());
  const tenderId = await ask(landlord);
  await submitOffer(plumber, tenderId, offer());
  await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { procurementId: tenderId } })).id, 1);
  await startWork(plumber, request.id);
  await finishWork(plumber, request.id, null);
  await confirmWork(tenant, request.id);
  await closeRequest(landlord, request.id);

  expect(await decisions(landlord)).toEqual(["ASKED", "CHOSEN"].map((decision) => ({ ...about, decision, actorName: "Owner" })));
  expect(await decisions(owner)).toEqual(["STOPPED", "ASKED", "CLOSED"].map((decision) => ({ ...about, decision, actorName: "Unit owner" })));
  // This is only between the owners.
  for (const other of [tenant, plumber]) expect(await told(other)).not.toContain("otherOwnerDecided");
});

test("the other owner is told about a rejected request", async () => {
  const { owner, landlord, request } = await shared();
  await rejectRequest(landlord, request.id, "Already repaired");
  expect(await decisions(owner)).toMatchObject([{ decision: "REJECTED", actorName: "Unit owner" }]);
  expect(await decisions(landlord)).toEqual([]);
});

test("an owner who handles the requests alone is not told about their own decisions", async () => {
  const { owner, request } = await repair("chosen");
  expect(await told(owner)).not.toContain("otherOwnerDecided");
  expect(await requestDetails(owner, request.id)).toMatchObject({ ownsPlace: true });
});

test("the owner of the building reads whose unit it is", async () => {
  const { owner, landlord, tenant, request } = await shared();
  expect(await requestDetails(owner, request.id)).toMatchObject({ ownerName: "Unit owner", ownsPlace: false });
  expect(await requestDetails(landlord, request.id)).toMatchObject({ ownsPlace: true });
  expect(await requestDetails(tenant, request.id)).toMatchObject({ ownerName: "Unit owner", ownsPlace: false });
});

test("both owners rate the worker once, and each reads only their own rating as theirs", async () => {
  const { owner, landlord, tenant, plumber, request, ask } = await shared();
  await submitOffer(plumber, await ask(), offer());
  await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { workerId: plumber.id } })).id, 1);
  await startWork(plumber, request.id);
  await finishWork(plumber, request.id, null);
  await confirmWork(tenant, request.id);
  await closeRequest(owner, request.id);

  await rateWorker(owner, request.id, 5, "Quick and clean");
  expect(await requestDetails(owner, request.id)).toMatchObject({ can: { rate: false }, work: { ratings: { owner: { rating: 5 } } } });
  expect(await requestDetails(landlord, request.id)).toMatchObject({ can: { rate: true }, work: { ratings: { owner: null } } });

  await rateWorker(landlord, request.id, 2, "Left the old pipe behind");
  expect(await requestDetails(owner, request.id)).toMatchObject({ work: { ratings: { owner: { rating: 5 } } } });
  expect(await requestDetails(landlord, request.id)).toMatchObject({ can: { rate: false }, work: { ratings: { owner: { rating: 2 } } } });
  for (const viewer of [owner, landlord]) await refused(rateWorker(viewer, request.id, 1, null), "ALREADY_RATED");

  // The worker is told about both, and both count.
  expect((await told(plumber)).filter((key) => key === "ownerFeedbackReceived")).toHaveLength(2);
  expect(await workerPage(owner, plumber.id)).toMatchObject({ rating: 3.5, ratings: 2 });
});

test("a report for the unit still reaches both owners", async () => {
  const { owner, landlord, tenant, tenancy, category } = await shared();
  const { id } = await createRequest(tenant, { tenancyId: tenancy.id, categoryId: category.id, title: "Cold radiator", description: "It stays cold", urgency: "NORMAL" });
  for (const viewer of [owner, landlord]) expect(await db.notification.count({ where: { recipientId: viewer.id, messageKey: "maintenanceRequestCreated", resourceId: id } })).toBe(1);
});
