import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { db } from "@/server/db";
import { openRequests } from "@/server/queries/requests";
import { openTender } from "@/server/services/tenders";
import { days, home, repair, statusOf } from "./world";

const runMigration = (name: string) => db.$executeRawUnsafe(readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8"));

test("a request that an earlier version marked as assigned without a worker can start again", async () => {
  const reported = await repair("reported");
  const offered = await repair("offered");
  const chosen = await repair("chosen");
  await db.maintenanceRequest.updateMany({ where: { id: { in: [reported.request.id, offered.request.id] } }, data: { status: "ASSIGNED" } });

  await runMigration("20261225000000_requests_without_worker");

  expect(await statusOf(reported.request.id)).toBe("SUBMITTED");
  expect(await openRequests(reported.owner)).toMatchObject([{ step: "findWorker", mine: true }]);
  await openTender(reported.owner, { requestId: reported.request.id, mode: "INVITED", workerIds: [reported.plumber.id], title: "Leak", brief: "Kitchen sink leak", deadline: days(3) });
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

test("units lose the characters that nobody can see in their names", async () => {
  const { building, unit, secondUnit } = await home();
  const other = await home();
  const rename = (id: string, label: string) => db.unit.update({ where: { id }, data: { label } });
  await rename(unit.id, "\u0650\u0650\u0650\u0650\u0650A03");
  await rename(secondUnit.id, "شِقّة 2");
  // The clean name is already used in this building, so the owner has to decide.
  await rename(other.unit.id, "A03");
  await rename(other.secondUnit.id, "A03\u200f");
  const twins = await home();
  await rename(twins.unit.id, "B1\u200b");
  await rename(twins.secondUnit.id, "\u200bB1");

  await runMigration("20261225020000_invisible_characters");

  const labelsOf = async (buildingId: string) => (await db.unit.findMany({ where: { buildingId }, orderBy: { label: "asc" } })).map(({ label }) => label);
  expect((await labelsOf(building.id)).sort()).toEqual(["A03", "شِقّة 2"]);
  expect((await labelsOf(other.building.id)).sort()).toEqual(["A03", "A03\u200f"]);
  expect((await labelsOf(twins.building.id)).filter((label) => label === "B1")).toHaveLength(1);
});

test("units get Latin digits in their names, and no building has a name twice", async () => {
  const rename = (id: string, label: string, archivedAt: Date | null = null) => db.unit.update({ where: { id }, data: { label, archivedAt } });
  const alone = await home();
  await rename(alone.unit.id, "محل ٢");
  await rename(alone.secondUnit.id, "۱۲");
  // Both are in use, so the second one gets a number behind its name.
  const both = await home();
  await rename(both.secondUnit.id, "٢");
  await rename(both.unit.id, "2");
  const twins = await home();
  await rename(twins.unit.id, "٣");
  await rename(twins.secondUnit.id, "۳");
  // An archived unit gives up its name, as it does when another unit is renamed.
  const archived = await home();
  await rename(archived.unit.id, "4", new Date("2026-12-24T23:00:00Z"));
  await rename(archived.secondUnit.id, "٤");
  const busy = await home();
  await rename(busy.unit.id, "5");
  await rename(busy.secondUnit.id, "٥", new Date());

  await runMigration("20261226010000_latin_digits_in_unit_names");
  await runMigration("20261226010000_latin_digits_in_unit_names");

  const labelsOf = async ({ unit, secondUnit }: typeof alone) => {
    const labels = new Map((await db.unit.findMany({ where: { id: { in: [unit.id, secondUnit.id] } } })).map(({ id, label }) => [id, label]));
    return [labels.get(unit.id), labels.get(secondUnit.id)];
  };
  expect(await labelsOf(alone)).toEqual(["محل 2", "12"]);
  expect(await labelsOf(both)).toEqual(["2", "2 (2)"]);
  expect((await labelsOf(twins)).sort()).toEqual(["3", "3 (2)"]);
  expect(await labelsOf(archived)).toEqual(["4 (2026-12-25)", "4"]);
  expect(await labelsOf(busy)).toEqual(["5", "5 (2)"]);
});
