import { beforeAll, describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { ownerBuildings } from "@/server/queries/properties";
import { openPage, openRequests } from "@/server/queries/requests";
import { tendersFor } from "@/server/queries/tenders";
import { person, repair } from "./world";

const MANY = 263;
let world: Awaited<ReturnType<typeof repair>>;

/** One more than fits on a few pages, all saved at the same moment: nothing but the id tells their order. */
beforeAll(async () => {
  world = await repair("offers");
  const { tenant, unit, tenancy, category } = world;
  const updatedAt = new Date();
  const request = { tenantId: tenant.id, createdById: tenant.id, unitId: unit.id, tenancyId: tenancy.id, categoryId: category.id, description: "Leak", updatedAt };
  await db.maintenanceRequest.createMany({
    data: Array.from({ length: MANY }, (_, index) => ({ ...request, id: `${unit.id}-${index}`, title: `Leak ${index}`, status: "PROCUREMENT" as const, urgency: index % 9 ? ("NORMAL" as const) : ("URGENT" as const) })),
  });
  await db.procurement.createMany({
    data: Array.from({ length: MANY }, (_, index) => ({
      requestId: `${unit.id}-${index}`,
      roundNumber: 1,
      mode: "PUBLIC" as const,
      state: "OPEN" as const,
      title: `Leak ${index}`,
      categorySnapshot: category.code,
      areaSnapshot: "Ramallah",
      openedAt: updatedAt,
    })),
  });
});

/** Only of this unit: other tests report problems at the same time, and administrators see them all. */
async function allPages(viewer: Viewer) {
  const pages = [];
  for (let page = 1; ; page++) {
    const { rows, hasMore } = await openPage(viewer, page, { unitId: world.unit.id });
    pages.push(rows);
    if (!hasMore) return pages;
  }
}

describe("more than 200 open requests", () => {
  test("the owner counts all of them, and reaches each one on a page", async () => {
    const { owner, unit } = world;
    const rows = await openRequests(owner);
    expect(rows).toHaveLength(MANY + 1);
    const { buildings } = await ownerBuildings(owner);
    expect(buildings[0].units.find(({ id }) => id === unit.id)!.requests.count).toBe(MANY + 1);
    expect((await allPages(owner)).flat().map(({ id }) => id)).toEqual(rows.map(({ id }) => id));
  });

  test("so does an administrator, with the urgent ones first", async () => {
    const pages = await allPages(await person("SUPER_ADMIN"));
    const rows = pages.flat();
    expect(rows).toHaveLength(MANY + 1);
    expect(new Set(rows.map(({ id }) => id)).size).toBe(MANY + 1);
    const urgent = rows.map((row) => row.urgency === "URGENT");
    expect(urgent.indexOf(false)).toBe(urgent.filter(Boolean).length);
    expect(pages.map((page) => page.length)).toEqual([50, 50, 50, 50, 50, 14]);
  });

  test("a page after the last one is empty", async () => {
    expect(await openPage(world.owner, 1000)).toEqual({ rows: [], hasMore: false });
  });
});

test("a worker sees every open job", async () => {
  expect((await tendersFor(world.plumber)).fresh).toHaveLength(MANY + 1);
});
