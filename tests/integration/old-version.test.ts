import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, test } from "vitest";
import { testDatabaseUrl } from "./url";

const NAME = "20261229000000_old_version";
const read = (name: string) => readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");

// The tables as they were before this migration, in a schema of their own.
const schema = `old_${randomUUID().replaceAll("-", "")}`;
const url = new URL(testDatabaseUrl());
url.searchParams.set("schema", schema);
const db = new PrismaClient({ datasourceUrl: url.href });

/** Runs a file the way a deployment does: all of it, or nothing. */
function run(sql: string) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "execute", "--stdin", "--url", url.href], { input: sql, encoding: "utf8" });
  return { status, said: stdout + stderr };
}

beforeAll(async () => {
  await db.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  const earlier = readdirSync("prisma/migrations").filter((name) => /^\d/.test(name) && name < NAME);
  expect(run(earlier.sort().map(read).join("\n"))).toMatchObject({ status: 0 });
  const row = (sql: string) => db.$executeRawUnsafe(sql);
  await row(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('u', 'Owner', 'owner@example.test', now())`);
  await row(`INSERT INTO "Building" ("id", "ownerId", "name", "address", "area", "joinCode") VALUES ('b', 'u', 'Olive Tower', '12 Jaffa Street', 'Ramallah', 'BUILDING')`);
  await row(`INSERT INTO "Unit" ("id", "buildingId", "ownerId", "label", "joinCode", "type") VALUES ('n', 'b', 'u', '1', 'UNIT', 'APARTMENT')`);
  await row(`INSERT INTO "ServiceCategory" ("id", "code", "nameAr", "nameEn") VALUES ('c', 'C', 'سباكة', 'Plumbing')`);
  await row(`INSERT INTO "MaintenanceRequest" ("id", "buildingId", "createdById", "categoryId", "title", "description", "urgency", "updatedAt") VALUES ('low', 'b', 'u', 'c', 'Door', 'Door', 'LOW', now()), ('urgent', 'b', 'u', 'c', 'Leak', 'Leak', 'URGENT', now())`);
  await row(`INSERT INTO "Procurement" ("id", "requestId", "roundNumber", "mode", "categorySnapshot", "areaSnapshot") VALUES ('p', 'low', 1, 'PUBLIC', 'C', 'Ramallah')`);
  await row(`INSERT INTO "MembershipRequest" ("id", "tenantId", "unitId", "state", "decisionReason") VALUES ('m', 'u', 'n', 'WITHDRAWN', 'DUPLICATE')`);
  await row(`INSERT INTO "UnitOwnershipRequest" ("id", "applicantId", "unitId", "state", "decisionReason") VALUES ('o', 'u', 'n', 'REJECTED', 'وحدة مرتبطة بمالك آخر')`);
});

afterAll(async () => {
  await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await db.$disconnect();
});

test.each([
  ["Attachment", `INSERT INTO "Attachment" ("id", "uploaderId", "storageKey", "originalFilename", "mimeType", "byteSize") VALUES ('a', 'u', 'k', 'leak.jpg', 'image/jpeg', 1)`, `DELETE FROM "Attachment"`],
  ["Procurement.budget", `UPDATE "Procurement" SET "budget" = 5000`, `UPDATE "Procurement" SET "budget" = NULL`],
  ["MembershipRequest.decisionReason", `UPDATE "MembershipRequest" SET "decisionReason" = 'Moved away'`, `UPDATE "MembershipRequest" SET "decisionReason" = 'DUPLICATE'`],
])("removing the old version stops at data in %s, and leaves everything as it was", async (name, add, remove) => {
  await db.$executeRawUnsafe(add);
  const { status, said } = run(read(NAME));
  await db.$executeRawUnsafe(remove);
  expect(status).not.toBe(0);
  expect(said).toContain(`Not empty: ${name}. Nothing was removed.`);
  for (const table of ["AdminEvaluation", "WorkerEvidence", "Attachment", "PaymentRecord"]) expect(await db.$queryRawUnsafe(`SELECT count(*)::int AS count FROM "${table}"`)).toEqual([{ count: 0 }]);
});

test("without such data it goes, and the requests stay", async () => {
  expect(run(read(NAME))).toMatchObject({ status: 0 });
  expect(await db.maintenanceRequest.findMany({ orderBy: { id: "asc" }, select: { id: true, urgency: true, procurements: { select: { mode: true } } } })).toEqual([
    { id: "low", urgency: "NORMAL", procurements: [{ mode: "PUBLIC" }] },
    { id: "urgent", urgency: "URGENT", procurements: [] },
  ]);
  expect(await db.membershipRequest.findMany({ select: { state: true } })).toEqual([{ state: "WITHDRAWN" }]);
  expect(await db.unitOwnershipRequest.findMany({ select: { state: true } })).toEqual([{ state: "REJECTED" }]);
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = ${schema} AND tablename IN ('AdminEvaluation', 'WorkerEvidence', 'Attachment', 'PaymentRecord')`;
  expect(tables).toEqual([]);
});
