import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { db } from "@/server/db";
import { openRequests } from "@/server/queries/requests";
import { openTender } from "@/server/services/tenders";
import { days, repair, statusOf } from "./world";

const runMigration = (name: string) => db.$executeRawUnsafe(readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8"));

test("a request that an earlier version marked as assigned without a worker can start again", async () => {
  const reported = await repair("reported");
  const offered = await repair("offered");
  const chosen = await repair("chosen");
  await db.maintenanceRequest.updateMany({ where: { id: { in: [reported.request.id, offered.request.id] } }, data: { status: "ASSIGNED" } });

  await runMigration("20261225000000_requests_without_worker");

  expect(await statusOf(reported.request.id)).toBe("SUBMITTED");
  expect(await openRequests(reported.owner)).toMatchObject([{ step: "findWorker", mine: true }]);
  await openTender(reported.owner, { requestId: reported.request.id, mode: "INVITED", workerIds: [reported.plumber.id], brief: "Kitchen sink leak", deadline: days(3) });
  // Its offers are still open, so the owner can choose one.
  expect(await statusOf(offered.request.id)).toBe("PROCUREMENT");
  expect(await openRequests(offered.owner)).toMatchObject([{ step: "chooseOffer", mine: true }]);
  expect(await statusOf(chosen.request.id)).toBe("ASSIGNED");
});

test("comments saved for everyone before a worker was chosen are for the tenant and the owner again", async () => {
  const waiting = await repair("offered");
  const chosen = await repair("chosen");
  const saved = async (world: typeof waiting, text: string, createdAt: Date) =>
    (await db.comment.create({ data: { requestId: world.request.id, authorId: world.tenant.id, text, audience: "JOB_PARTICIPANTS", createdAt } })).id;
  const early = await saved(chosen, "Before the choice", days(-1));
  const later = await saved(chosen, "After the choice", new Date());
  const unanswered = await saved(waiting, "Nobody is chosen yet", new Date());

  await runMigration("20261225010000_early_comments");

  const audienceOf = async (id: string) => (await db.comment.findUniqueOrThrow({ where: { id } })).audience;
  expect(await audienceOf(early)).toBe("TENANT_OWNER");
  expect(await audienceOf(unanswered)).toBe("TENANT_OWNER");
  expect(await audienceOf(later)).toBe("JOB_PARTICIPANTS");
});
