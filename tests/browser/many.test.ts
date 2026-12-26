import { beforeAll, expect, test } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { repair } from "../integration/world";
import { visit } from "./visit";

let world: Awaited<ReturnType<typeof repair>>;

/** With the one of the world: 70 requests that wait for the owner, 71 jobs that wait for the worker. */
beforeAll(async () => {
  world = await repair("offers");
  const { owner, unit, category } = world;
  const ids = Array.from({ length: 70 }, (_, index) => `${unit.id}-${index}`);
  await db.maintenanceRequest.createMany({
    data: ids.map((id, index) => ({ id, unitId: unit.id, createdById: owner.id, categoryId: category.id, title: `Leak ${index}`, description: "Leak", status: "PROCUREMENT", updatedAt: new Date(Date.now() - index * 60_000) })),
  });
  await db.procurement.createMany({
    data: ids.map((requestId, index) => ({ requestId, roundNumber: 1, mode: "PUBLIC", state: "OPEN", title: `Leak ${index}`, categorySnapshot: category.code, areaSnapshot: "Ramallah", openedAt: new Date(Date.now() - index * 60_000), deadline: null })),
  });
});

test("an owner reaches the oldest open request on the second page", async () => {
  const page = await visit(world.owner, `/requests?unit=${world.unit.id}`);
  const rows = page.getByRole("main").getByRole("link", { name: /Leak/ });
  await expect.poll(() => rows.count()).toBe(50);
  await page.getByRole("link", { name: en.ui.next }).click();
  await page.waitForURL(`**/requests?unit=${world.unit.id}&page=2`);
  await page.getByText("Leak 69").waitFor();
  await expect.poll(() => rows.count()).toBe(21);
  expect(await page.getByRole("link", { name: en.ui.next }).count()).toBe(0);
});

test("the home page of a worker counts every job, and leads to the rest of them", async () => {
  const page = await visit(world.plumber, "/dashboard", { locale: "ar" });
  await page.getByRole("heading", { level: 1, name: "71 أمرًا بانتظارك" }).waitFor();
  await page.getByRole("main").getByRole("link", { name: `${ar.nav.tenders} (71)` }).click();
  await page.getByRole("link", { name: ar.ui.next }).click();
  await page.waitForURL("**/tenders?page=2");
  await page.getByText("Leak 69").waitFor();
});
