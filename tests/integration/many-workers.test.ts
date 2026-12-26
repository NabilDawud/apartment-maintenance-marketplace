import { beforeAll, describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { openRequests, requestDetails } from "@/server/queries/requests";
import { listWorkers, workersOfTrade } from "@/server/queries/workers";
import { changeTender, openTender } from "@/server/services/tenders";
import { createRequest, reportAsOwner } from "@/server/services/requests";
import { manyWorkers, person, refused, region, repair, trade, worker } from "./world";

describe("the list of workers", () => {
  let owner: Viewer;
  let categoryId: string;
  let best: string;

  beforeAll(async () => {
    const world = await repair("finished");
    ({ owner } = world);
    best = world.plumber.id;
    categoryId = world.category.id;
    const order = await db.workOrder.findFirstOrThrow({ where: { workerId: best } });
    await db.ownerFeedback.create({ data: { workOrderId: order.id, ownerId: owner.id, workerId: best, rating: 4 } });
    // Several have the same name.
    await manyWorkers(categoryId, Array.from({ length: 45 }, (_, index) => (index < 30 ? "Same name" : `Zaid ${index}`)));
  });

  test("has pages, the best rated first, and shows everybody once", async () => {
    const pages = await Promise.all([1, 2, 3, 4].map((page) => listWorkers(owner, { categoryId, page })));
    expect(pages.map(({ rows, hasMore }) => [rows.length, hasMore])).toEqual([[20, true], [20, true], [6, false], [0, false]]);
    expect(pages[0].rows[0]).toMatchObject({ id: best, name: "Plumber", rating: 4, ratings: 1, areas: [{ nameEn: "Ramallah" }] });
    expect(new Set(pages.flatMap(({ rows }) => rows.map(({ id }) => id))).size).toBe(46);
  });

  test("finds a worker by a part of the name, only inside the trade", async () => {
    const other = await trade();
    await worker(other.id, "Zaid from elsewhere");
    const names = async (search: string) => (await listWorkers(owner, { categoryId, search })).rows.map(({ name }) => name);
    expect(await names("  zAID 3")).toEqual(["Zaid 30", "Zaid 31", "Zaid 32", "Zaid 33", "Zaid 34", "Zaid 35", "Zaid 36", "Zaid 37", "Zaid 38", "Zaid 39"]);
    expect(await names("%")).toEqual([]);
    expect((await listWorkers(owner, { search: "from elsewhere", categoryId: other.id })).rows).toHaveLength(1);
  });

  test("an owner who asks for offers gets all of the trade, the best first, and nothing private", async () => {
    const found = await workersOfTrade(owner, categoryId);
    expect(found).toHaveLength(46);
    expect(found[0]).toEqual({ id: best, name: "Plumber", rating: 4, ratings: 1, areas: [{ id: await region(), nameAr: "رام الله", nameEn: "Ramallah" }] });
    await refused(workersOfTrade(await person("TENANT"), categoryId), "NOT_ALLOWED");
  });
});

describe("whether somebody can still answer", () => {
  const everyone = { workerIds: [], openToAll: true, deadline: null };

  test("is worked out for each request of a list on its own", async () => {
    const { owner, tenant, tenancy, plumber, category, tenderId, request } = await repair("offers");
    const empty = await trade();
    const second = await createRequest(tenant, { tenancyId: tenancy.id, categoryId: empty.id, title: "Paint", description: "Paint", urgency: "NORMAL" });
    const third = await createRequest(tenant, { tenancyId: tenancy.id, categoryId: category.id, title: "Tap", description: "Tap", urgency: "NORMAL" });
    for (const { id } of [second, third]) await openTender(owner, { requestId: id, mode: "PUBLIC", workerIds: [], title: "Work", brief: "Work", deadline: null });
    const steps = async () => {
      const rows = await openRequests(owner);
      const inList = [request, second, third].map(({ id }) => rows.find((row) => row.id === id)!.step);
      // The page of a request says the same as the list.
      expect(await Promise.all([request, second, third].map(async ({ id }) => (await requestDetails(owner, id))!.step))).toEqual(inList);
      return inList;
    };
    expect(await steps()).toEqual(["sendOffers", "noWorkers", "sendOffers"]);

    // Everybody who was asked has declined. Only a round for everyone goes on when somebody new comes.
    await db.tenderInvitation.updateMany({ where: { workerId: plumber.id }, data: { response: "DECLINED" } });
    expect(await steps()).toEqual(["inviteOthers", "noWorkers", "noWorkers"]);
    const later = await worker(category.id, "Approved later");
    expect(await steps()).toEqual(["inviteOthers", "noWorkers", "sendOffers"]);
    await db.user.update({ where: { id: later.id }, data: { isActive: false } });
    expect(await steps()).toEqual(["inviteOthers", "noWorkers", "noWorkers"]);

    // Somebody from another area counts when they were asked, or when the building has no area.
    const far = await worker(category.id, "Far", true, await region("ELSEWHERE"));
    expect(await steps()).toEqual(["inviteOthers", "noWorkers", "noWorkers"]);
    await db.building.updateMany({ where: { ownerId: owner.id }, data: { regionId: null } });
    expect(await steps()).toEqual(["inviteOthers", "noWorkers", "sendOffers"]);
    await changeTender(owner, tenderId, { ...everyone, openToAll: false, workerIds: [far.id] });
    expect(await steps()).toEqual(["sendOffers", "noWorkers", "sendOffers"]);
    await db.workerProfile.update({ where: { id: far.id }, data: { status: "SUSPENDED" } });
    expect(await steps()).toEqual(["inviteOthers", "noWorkers", "noWorkers"]);
  });

  test("also for the shared parts of a building", async () => {
    const { owner, building, category } = await repair("reported");
    const { id } = await reportAsOwner(owner, { place: { buildingId: building.id }, categoryId: category.id, title: "Lamp", description: "Lamp", urgency: "NORMAL" });
    await openTender(owner, { requestId: id, mode: "PUBLIC", workerIds: [], title: "Lamp", brief: "Lamp", deadline: null });
    expect((await openRequests(owner)).find((row) => row.id === id)?.step).toBe("sendOffers");
    await db.workerServiceArea.updateMany({ where: { worker: { categories: { some: { categoryId: category.id } } } }, data: { areaId: await region("ELSEWHERE") } });
    await db.tenderInvitation.deleteMany({ where: { procurement: { requestId: id } } });
    expect((await openRequests(owner)).find((row) => row.id === id)?.step).toBe("noWorkers");
  });
});
