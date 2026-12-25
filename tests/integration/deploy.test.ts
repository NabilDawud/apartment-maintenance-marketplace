import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readdirSync } from "node:fs";
import { afterEach, expect, test } from "vitest";
import { db } from "@/server/db";
import { testDatabaseUrl } from "./url";

// Each test gets an empty schema of its own, so that nothing here touches the tables of the other tests.
let schema = "";
const address = () => {
  schema = `deploy_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(testDatabaseUrl());
  url.searchParams.set("schema", schema);
  return url.href;
};
afterEach(() => db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`));

const tables = async () => (await db.$queryRaw<{ name: string }[]>`SELECT tablename AS name FROM pg_tables WHERE schemaname = ${schema}`).map(({ name }) => name);

/** The last step of a build on Vercel. DATABASE_URL leads nowhere: changes need the direct address. */
function deploy(settings: { VERCEL_ENV?: string; DATABASE_URL_UNPOOLED?: string }) {
  const env = { ...process.env, VERCEL_ENV: "", DATABASE_URL_UNPOOLED: "", DATABASE_URL: "postgresql://nobody@127.0.0.1:1/pooled", ...settings };
  const { status, stdout, stderr } = spawnSync(process.execPath, ["prisma/deploy.mjs"], { env, encoding: "utf8" });
  return { status, said: stdout + stderr };
}

test("a production build applies new migrations, and only once", async () => {
  const production = { VERCEL_ENV: "production", DATABASE_URL_UNPOOLED: address() };

  expect(deploy(production)).toMatchObject({ status: 0 });
  expect(await tables()).toEqual(expect.arrayContaining(["User", "MaintenanceRequest"]));
  const applied = await db.$queryRawUnsafe<unknown[]>(`SELECT 1 FROM "${schema}"."_prisma_migrations" WHERE finished_at IS NOT NULL`);
  expect(applied).toHaveLength(readdirSync("prisma/migrations", { withFileTypes: true }).filter((entry) => entry.isDirectory()).length);

  const again = deploy(production);
  expect(again.status).toBe(0);
  expect(again.said).toContain("No pending migrations");
});

test.each(["preview", "development", ""])("a build for “%s” changes no database, even with an address", async (VERCEL_ENV) => {
  expect(deploy({ VERCEL_ENV, DATABASE_URL_UNPOOLED: address() })).toMatchObject({ status: 0 });
  expect(await tables()).toEqual([]);
});

test("a production build without the direct address fails and says what is missing", () => {
  const { status, said } = deploy({ VERCEL_ENV: "production" });
  expect(status).toBe(1);
  expect(said).toContain("DATABASE_URL_UNPOOLED");
});

test("a migration that fails also fails the build, and leaves nothing half done", async () => {
  const DATABASE_URL_UNPOOLED = address();
  // The last table of the first migration needs this name too. All tables before it have been created by then.
  await db.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await db.$executeRawUnsafe(`CREATE TYPE "${schema}"."AuditEvent" AS ENUM ('IN_THE_WAY')`);

  const { status, said } = deploy({ VERCEL_ENV: "production", DATABASE_URL_UNPOOLED });

  expect(status).toBe(1);
  expect(said).toContain("does not go online");
  expect(await tables()).toEqual(["_prisma_migrations"]);
});

/** A door in front of the database that keeps everyone waiting, as Neon does while a sleeping database wakes up. */
const slowDoor = `
  const net = require("node:net");
  const [host, port, wait] = process.argv.slice(1);
  net.createServer((visitor) => {
    visitor.on("error", () => {});
    setTimeout(() => {
      const database = net.connect(Number(port), host).on("error", () => visitor.destroy());
      visitor.pipe(database).pipe(visitor);
    }, Number(wait));
  }).listen(0, "127.0.0.1", function () { console.log(this.address().port); });
`;

test("a production build waits for a database that is still waking up", async () => {
  const url = new URL(address());
  const door = spawn(process.execPath, ["-e", slowDoor, url.hostname, url.port || "5432", "7000"], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    const [port] = await once(door.stdout, "data");
    url.hostname = "127.0.0.1";
    url.port = String(port).trim();

    const { status, said } = deploy({ VERCEL_ENV: "production", DATABASE_URL_UNPOOLED: url.href });

    expect(said).not.toContain("P1001");
    expect(status).toBe(0);
    expect(await tables()).toContain("User");
  } finally {
    door.kill();
  }
}, 60_000);
