import { describe, expect, test } from "vitest";
import { db } from "@/server/db";
import { reinstateWorker, suspendWorker, switchOff } from "@/server/services/people";
import { awardOffer } from "@/server/services/tenders";
import { submitProfile } from "@/server/services/workers";
import { person, repair, statusOf, told } from "./world";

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
