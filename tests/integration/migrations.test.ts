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
