import { describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { askToJoin, decideMembership, withdrawJoinRequest } from "@/server/services/memberships";
import { reinstateWorker, suspendWorker, switchOff } from "@/server/services/people";
import { archiveBuilding, archiveUnit, renewCode } from "@/server/services/properties";
import { cancelRequest } from "@/server/services/requests";
import { awardOffer, changeTender, closeTender } from "@/server/services/tenders";
import { submitProfile } from "@/server/services/workers";
import { home, person, refused, repair, statusOf, told } from "./world";

/** Which of the two comes first is up to the database, so each pair runs several times. */
const TIMES = 10;
const outcome = ([, second]: PromiseSettledResult<unknown>[]) => (second.status === "fulfilled" ? "done" : second.reason.code);

describe("a decision of an administrator holds", () => {
  test("when the worker sends a changed profile at the same moment", async () => {
    const boss = await person("SUPER_ADMIN");
    const { plumber, category } = await repair("reported");
    const { areaId } = await db.workerServiceArea.findFirstOrThrow({ where: { workerId: plumber.id } });
    for (let round = 0; round < TIMES; round++) {
      const results = await Promise.allSettled([
        suspendWorker(boss, plumber.id, "Complaints"),
        submitProfile(plumber, { bio: `Version ${round}`, yearsOfExperience: 10, categoryIds: [category.id], areaIds: [areaId] }),
      ]);
      expect(results[0].status).toBe("fulfilled");
      expect(["done", "NOT_ALLOWED"]).toContain(outcome(results));
      expect(await db.workerProfile.findUniqueOrThrow({ where: { id: plumber.id } })).toMatchObject({ status: "SUSPENDED", decisionReason: "Complaints" });
      await reinstateWorker(boss, plumber.id);
    }
  });

  // Either the owner hears that the worker of the job was stopped, or the worker is not chosen at all.
  test.each([
    ["suspended", suspendWorker, "jobWorkerSuspended"],
    ["switched off", switchOff, "jobWorkerGone"],
  ] as const)("when the worker is chosen and %s at the same moment", async (_, stop, message) => {
    const boss = await person("SUPER_ADMIN");
    for (let round = 0; round < TIMES; round++) {
      const { owner, plumber, request, offerId } = await repair("offered");
      const results = await Promise.allSettled([stop(boss, plumber.id, "Complaints"), awardOffer(owner, offerId, 1)]);
      expect(results[0].status).toBe("fulfilled");
      const chosen = outcome(results) === "done";
      if (!chosen) expect(outcome(results)).toBe("WORKER_NOT_AVAILABLE");
      expect(await statusOf(request.id)).toBe(chosen ? "ASSIGNED" : "PROCUREMENT");
      expect((await told(owner)).includes(message)).toBe(chosen);
    }
  });
});

describe("a unit that is archived while somebody joins", () => {
  const codes = (results: PromiseSettledResult<unknown>[]) => results.map((result) => (result.status === "fulfilled" ? "done" : (result.reason.code ?? result.reason)));
  const emptyHome = async () => {
    const place = await home();
    await db.tenancy.updateMany({ where: { unitId: place.unit.id }, data: { endedAt: new Date() } });
    return place;
  };

  test.each([
    ["a tenant asks and the unit goes", "TENANT", (owner: Viewer, place: { unit: { id: string } }) => archiveUnit(owner, place.unit.id)],
    ["a tenant asks and the building goes", "TENANT", (owner: Viewer, place: { building: { id: string } }) => archiveBuilding(owner, place.building.id)],
    ["an owner asks and the unit goes", "OWNER", (owner: Viewer, place: { unit: { id: string } }) => archiveUnit(owner, place.unit.id)],
  ] as const)("%s: nobody waits for an answer that never comes", async (_, role, archive) => {
    for (let round = 0; round < 2 * TIMES; round++) {
      const place = await emptyHome();
      const asking = await person(role);
      const results = codes(await Promise.allSettled([askToJoin(asking, place.unit.joinCode), archive(place.owner, place)]));
      expect([["done", "done"], ["CODE_NOT_FOUND", "done"]]).toContainEqual(results);
      const open = { where: { unitId: place.unit.id, state: "PENDING" as const } };
      expect((await db.membershipRequest.count(open)) + (await db.unitOwnershipRequest.count(open))).toBe(0);
      // Who asked just before reads the answer.
      expect(await told(asking)).toEqual(results[0] === "done" ? [role === "TENANT" ? "membershipDecided" : "unitOwnershipDecided"] : []);
    }
  });

  test("a tenant is approved: they live there, or the unit is gone", async () => {
    for (let round = 0; round < 2 * TIMES; round++) {
      const { owner, unit } = await emptyHome();
      const tenant = await person("TENANT");
      await askToJoin(tenant, unit.joinCode);
      const { id } = await db.membershipRequest.findFirstOrThrow({ where: { tenantId: tenant.id } });
      const results = codes(await Promise.allSettled([decideMembership(owner, id, "APPROVED"), archiveUnit(owner, unit.id)]));
      expect([["done", "UNIT_IN_USE"], ["ALREADY_DECIDED", "done"]]).toContainEqual(results);
      expect(await db.tenancy.count({ where: { unitId: unit.id, endedAt: null } })).toBe(results[0] === "done" ? 1 : 0);
    }
  });

  test("a tenant takes the request back: they read no answer to it", async () => {
    for (let round = 0; round < 2 * TIMES; round++) {
      const { owner, unit } = await emptyHome();
      const tenant = await person("TENANT");
      await askToJoin(tenant, unit.joinCode);
      const { id } = await db.membershipRequest.findFirstOrThrow({ where: { tenantId: tenant.id } });
      const results = codes(await Promise.allSettled([withdrawJoinRequest(tenant, id), archiveUnit(owner, unit.id)]));
      expect([["done", "done"], ["ALREADY_DECIDED", "done"]]).toContainEqual(results);
      expect((await db.membershipRequest.findUniqueOrThrow({ where: { id } })).state).toBe(results[0] === "done" ? "WITHDRAWN" : "REJECTED");
      expect(await told(tenant)).toEqual(results[0] === "done" ? [] : ["membershipDecided"]);
    }
  });
});

describe("a request that is cancelled while the owner decides about the offers", () => {
  /** What the person who was second reads. Anything else, such as a deadlock, fails the test. */
  const codes = (results: PromiseSettledResult<unknown>[]) => results.map((result) => (result.status === "fulfilled" ? "done" : (result.reason.code ?? result.reason)));

  test("by the tenant: one of the two happens, and the other person reads what it was", async () => {
    for (let round = 0; round < TIMES; round++) {
      const { owner, tenant, request, offerId } = await repair("offered");
      const results = codes(await Promise.allSettled([cancelRequest(tenant, request.id, null), awardOffer(owner, offerId, 1)]));
      expect([["done", "REQUEST_CANCELLED"], ["ALREADY_CHOSEN", "done"]]).toContainEqual(results);
      expect(await statusOf(request.id)).toBe(results[0] === "done" ? "CANCELLED" : "ASSIGNED");
    }
  });

  test("by the owner: a worker who was chosen just before is told", async () => {
    for (let round = 0; round < TIMES; round++) {
      const { owner, plumber, request, offerId } = await repair("offered");
      const results = codes(await Promise.allSettled([awardOffer(owner, offerId, 1), cancelRequest(owner, request.id, "Not needed any more")]));
      expect([["done", "done"], ["REQUEST_CANCELLED", "done"]]).toContainEqual(results);
      expect(await statusOf(request.id)).toBe("CANCELLED");
      expect(await told(plumber)).toContain(results[0] === "done" ? "requestCancelled" : "tenderClosed");
    }
  });

  test.each([
    ["stopped", (owner: Viewer, tenderId: string) => closeTender(owner, tenderId)],
    ["changed", (owner: Viewer, tenderId: string) => changeTender(owner, tenderId, { workerIds: [], openToAll: true, deadline: null })],
  ] as const)("when the offers are %s", async (_, decide) => {
    for (let round = 0; round < TIMES; round++) {
      const { owner, tenant, request, tenderId } = await repair("offered");
      const results = codes(await Promise.allSettled([cancelRequest(tenant, request.id, null), decide(owner, tenderId)]));
      expect(results[0]).toBe("done");
      expect(["done", "REQUEST_CANCELLED"]).toContain(results[1]);
      expect(await statusOf(request.id)).toBe("CANCELLED");
    }
  });

  test("two owners choose at the same moment: the second reads that a worker was chosen", async () => {
    for (let round = 0; round < TIMES; round++) {
      const { owner, offerId } = await repair("offered");
      const results = codes(await Promise.allSettled([awardOffer(owner, offerId, 1), awardOffer(owner, offerId, 1)]));
      expect(results.sort()).toEqual(["ALREADY_CHOSEN", "done"]);
    }
  });

  test("the same goes when some time lies between the two", async () => {
    const chosen = await repair("chosen");
    await refused(closeTender(chosen.owner, chosen.tenderId), "ALREADY_CHOSEN");
    await refused(awardOffer(chosen.owner, chosen.offerId, 1), "ALREADY_CHOSEN");
    await refused(cancelRequest(chosen.tenant, chosen.request.id, null), "ALREADY_CHOSEN");
    const cancelled = await repair("offered");
    await cancelRequest(cancelled.tenant, cancelled.request.id, null);
    await refused(closeTender(cancelled.owner, cancelled.tenderId), "REQUEST_CANCELLED");
    await refused(awardOffer(cancelled.owner, cancelled.offerId, 1), "REQUEST_CANCELLED");
  });
});

test("somebody who asks with a code while it is replaced is on the list, or reads that the code is wrong", async () => {
  for (let round = 0; round < TIMES; round++) {
    const { owner, unit } = await home();
    const tenant = await person("TENANT");
    const results = await Promise.allSettled([renewCode(owner, unit.id, unit.joinCode), askToJoin(tenant, unit.joinCode)]);
    expect(results[0].status).toBe("fulfilled");
    expect(["done", "CODE_NOT_FOUND"]).toContain(outcome(results));
    expect(await db.membershipRequest.count({ where: { tenantId: tenant.id, state: "PENDING" } })).toBe(outcome(results) === "done" ? 1 : 0);
  }
});
