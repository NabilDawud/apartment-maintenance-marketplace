import { beforeAll, describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { buildingDetails, ownerBuildings } from "@/server/queries/properties";
import { openRequests, requestDetails } from "@/server/queries/requests";
import { tenderDetails, tendersFor } from "@/server/queries/tenders";
import { listWorkers, workerPage } from "@/server/queries/workers";
import { askToJoin, decideOwnership } from "@/server/services/memberships";
import { addComment, cancelRequest } from "@/server/services/requests";
import { awardOffer, changeTender, closeTender, openTender } from "@/server/services/tenders";
import { submitProfile } from "@/server/services/workers";
import { person, refused, repair, worker } from "./world";

const text = (value: unknown) => JSON.stringify(value);

describe("before a worker is chosen", () => {
  let world: Awaited<ReturnType<typeof repair>>;
  beforeAll(async () => void (world = await repair("offers")));

  test("an invited worker sees the problem and the area, not the place or the people", async () => {
    const seen = text([await tendersFor(world.plumber), await tenderDetails(world.plumber, world.tenderId)]);
    expect(seen).toContain("Leak under the sink");
    expect(seen).toContain("Ramallah");
    for (const secret of ["Olive Tower", "12 Jaffa Street", world.tenant.email, world.owner.email, "Water drips", world.unit.joinCode, world.request.id]) {
      expect(seen).not.toContain(secret);
    }
    expect(await requestDetails(world.plumber, world.request.id)).toBeNull();
  });

  test("workers without approval, or in another trade, see nothing", async () => {
    await db.procurement.update({ where: { id: world.tenderId }, data: { mode: "PUBLIC" } });
    const unapproved = await worker(world.category.id, "New", false);
    const other = await worker((await db.serviceCategory.create({ data: { code: `X${Date.now()}`, nameAr: "دهان", nameEn: "Painting" } })).id, "Painter");
    const noProfile = await person("WORKER");
    for (const viewer of [unapproved, other, noProfile]) {
      expect(await tendersFor(viewer)).toEqual({ fresh: [], sent: [], declined: [] });
      expect(await tenderDetails(viewer, world.tenderId)).toBeNull();
    }
    const colleague = await worker(world.category.id, "Colleague");
    expect((await tendersFor(colleague)).fresh).toHaveLength(1);
  });
});

describe("an old invitation", () => {
  const secrets = (world: Awaited<ReturnType<typeof repair>>) => ["Olive Tower", "12 Jaffa Street", world.tenant.name, world.owner.name, "Water drips", world.request.id];

  async function invitedSecond() {
    const world = await repair("offered");
    const second = await worker(world.category.id, "Second");
    await changeTender(world.owner, world.tenderId, { workerIds: [second.id], openToAll: false, deadline: null });
    return { ...world, second };
  }

  test("tells the worker that somebody else was chosen, without the address or the names", async () => {
    const world = await invitedSecond();
    await awardOffer(world.owner, world.offerId, 1);
    const page = await tenderDetails(world.second, world.tenderId);
    expect(page).toMatchObject({ title: "Leak under the sink", result: "notChosen", canOffer: false, offer: null, jobId: null });
    for (const secret of [...secrets(world), "Plumber"]) expect(text(page)).not.toContain(secret);
  });

  test("tells the worker that the owner stopped, also when the request was cancelled", async () => {
    const stopped = await invitedSecond();
    await closeTender(stopped.owner, stopped.tenderId);
    expect(await tenderDetails(stopped.second, stopped.tenderId)).toMatchObject({ result: "closed", canOffer: false });
    const cancelled = await invitedSecond();
    await cancelRequest(cancelled.tenant, cancelled.request.id, null);
    expect(await tenderDetails(cancelled.second, cancelled.tenderId)).toMatchObject({ result: "closed", canOffer: false });
  });

  test("shows the job itself only to workers who are approved", async () => {
    const world = await repair("offers");
    const { areaId } = await db.workerServiceArea.findFirstOrThrow({ where: { workerId: world.plumber.id } });
    expect(await tenderDetails(world.plumber, world.tenderId)).toMatchObject({ isApproved: true, canOffer: true, brief: "Kitchen sink leak" });
    await submitProfile(world.plumber, { bio: "Now also heating", yearsOfExperience: 10, categoryIds: [world.category.id], areaIds: [areaId] });
    const page = await tenderDetails(world.plumber, world.tenderId);
    expect(page).toMatchObject({ title: "Leak under the sink", result: "open", isApproved: false, canOffer: false, brief: null });
    for (const secret of secrets(world)) expect(text(page)).not.toContain(secret);
  });

  test("a job that was open to everyone in the trade can still be opened after it is over", async () => {
    const world = await repair("offered");
    await changeTender(world.owner, world.tenderId, { workerIds: [], openToAll: true, deadline: null });
    const later = await worker(world.category.id, "Approved later");
    const other = await worker((await db.serviceCategory.create({ data: { code: `Y${Date.now()}`, nameAr: "نجارة", nameEn: "Carpentry" } })).id, "Carpenter");
    await awardOffer(world.owner, world.offerId, 1);
    expect(await tenderDetails(later, world.tenderId)).toMatchObject({ result: "notChosen" });
    expect(await tenderDetails(other, world.tenderId)).toBeNull();
  });
});

describe("a request", () => {
  let world: Awaited<ReturnType<typeof repair>>;
  beforeAll(async () => {
    world = await repair("chosen");
    await addComment(world.tenant, world.request.id, "PRIVATE for the owner", "TENANT_OWNER");
    await addComment(world.tenant, world.request.id, "Ring the bell twice", "JOB_PARTICIPANTS");
  });
  const see = (viewer: Viewer) => requestDetails(viewer, world.request.id);

  test("the chosen worker gets the address, the price and the terms", async () => {
    expect(await see(world.plumber)).toMatchObject({
      building: { name: "Olive Tower", address: "12 Jaffa Street" },
      unit: { label: "1" },
      work: { amountAgorot: 15_050, scope: "Replace the trap and test for leaks", duration: "2 hours" },
      can: { start: true, close: false, choosePrivacy: false },
    });
  });

  test("private notes stay between tenant and owner", async () => {
    for (const viewer of [world.tenant, world.owner]) expect(text(await see(viewer))).toContain("PRIVATE");
    for (const viewer of [world.plumber, await person("SUPER_ADMIN")]) {
      const seen = text(await see(viewer));
      expect(seen).not.toContain("PRIVATE");
      expect(seen).toContain("Ring the bell twice");
    }
    await refused(addComment(world.plumber, world.request.id, "Hello", "TENANT_OWNER"), "NOT_ALLOWED");
  });

  test("the tenant sees who is coming, but not the price", async () => {
    const seen = await see(world.tenant);
    expect(seen?.work).toMatchObject({ workerName: "Plumber", amountAgorot: null });
    expect(text(seen)).not.toContain("15050");
  });

  test("other people do not see it at all", async () => {
    for (const viewer of [await person("TENANT"), await person("OWNER"), await worker(world.category.id, "Other")]) {
      expect(await see(viewer)).toBeNull();
      expect(await openRequests(viewer)).toEqual([]);
      await refused(addComment(viewer, world.request.id, "Hello", "JOB_PARTICIPANTS"), "NOT_FOUND");
    }
  });

  test("nobody but administrators gets a worker's email address", async () => {
    for (const viewer of [world.tenant, world.owner]) {
      expect(text([await see(viewer), await listWorkers(viewer), await workerPage(viewer, world.plumber.id)])).not.toContain(world.plumber.email);
    }
    await refused(listWorkers(world.plumber), "NOT_ALLOWED");
  });
});

describe("comments from before a worker was chosen", () => {
  test("stay between the tenant and the owner, as the form says", async () => {
    const world = await repair("offered");
    await addComment(world.tenant, world.request.id, "EARLY question", "JOB_PARTICIPANTS");
    await awardOffer(world.owner, world.offerId, 1);
    await addComment(world.tenant, world.request.id, "Ring the bell twice", "JOB_PARTICIPANTS");
    for (const viewer of [world.tenant, world.owner]) expect(text(await requestDetails(viewer, world.request.id))).toContain("EARLY");
    for (const viewer of [world.plumber, await person("SUPER_ADMIN")]) {
      const seen = text(await requestDetails(viewer, world.request.id));
      expect(seen).not.toContain("EARLY");
      expect(seen).toContain("Ring the bell twice");
    }
  });
});

describe("a building owner and a unit that belongs to someone else", () => {
  test("the management option decides what they see, and what they may do", async () => {
    const world = await repair();
    const landlord = await person("OWNER", "Unit owner");
    await askToJoin(landlord, world.unit.joinCode);
    const ask = await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id } });
    await decideOwnership(world.owner, ask.id, "APPROVED");
    const tender = { requestId: world.request.id, mode: "INVITED" as const, workerIds: [world.plumber.id], title: "Leak", brief: "Leak", deadline: null };

    expect(await openRequests(world.owner)).toEqual([]);
    await refused(openTender(world.owner, tender), "NOT_FOUND");
    expect((await buildingDetails(world.owner, world.building.id))?.units[0]).toMatchObject({ otherOwner: "Unit owner", tenancies: [], light: "dark" });
    expect((await ownerBuildings(landlord)).others).toMatchObject([{ label: "1", light: "lit" }]);

    await db.building.update({ where: { id: world.building.id }, data: { canManageUnitRequests: true } });
    expect(await openRequests(world.owner)).toMatchObject([{ id: world.request.id, mine: true }]);
    expect((await requestDetails(world.owner, world.request.id))?.can.findWorker).toBe(true);
    await openTender(world.owner, tender);
    const { id } = await db.procurement.findFirstOrThrow({ where: { requestId: world.request.id } });
    await closeTender(landlord, id);
  });
});
