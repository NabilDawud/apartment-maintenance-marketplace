import { describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { reportedBefore, requestDetails } from "@/server/queries/requests";
import { endTenancy } from "@/server/services/memberships";
import { createRequest, rejectRequest } from "@/server/services/requests";
import { startWork } from "@/server/services/work";
import { db } from "@/server/db";
import { joinUnit, person, refused, repair, trade } from "./world";

const tenancyOf = async (tenant: Viewer, unitId: string) => (await db.tenancy.findFirstOrThrow({ where: { tenantId: tenant.id, unitId, endedAt: null } })).id;

/** Somebody moved out while a repair was open, and somebody else lives there now. */
async function newTenant(stage: Parameters<typeof repair>[0] = "reported") {
  const world = await repair(stage);
  await endTenancy(world.tenant, world.tenancy.id);
  const next = await person("TENANT", "Next");
  await joinUnit(world.owner, next, world.unit);
  return { ...world, next, home: await tenancyOf(next, world.unit.id) };
}

const report = (tenant: Viewer, tenancyId: string, categoryId: string, title = "Dripping tap") =>
  createRequest(tenant, { tenancyId, categoryId, title, description: "It drips", urgency: "NORMAL" });

describe("a problem that an earlier tenant reported", () => {
  test("the next tenant learns the unit and the trade, and nothing else", async () => {
    const { next, home, category, request } = await newTenant("chosen");
    expect(await reportedBefore(next)).toEqual([{ place: home, categoryId: category.id }]);
    expect(await requestDetails(next, request.id)).toBeNull();
  });

  test("it counts once for each trade, and only for the unit where it is", async () => {
    const { owner, tenant, unit, secondUnit, category, tenancy } = await repair();
    const other = await trade();
    await report(tenant, tenancy.id, category.id);
    await report(tenant, tenancy.id, other.id);
    await endTenancy(tenant, tenancy.id);
    const next = await person("TENANT", "Next");
    await joinUnit(owner, next, secondUnit);
    expect(await reportedBefore(next)).toEqual([]);
    await joinUnit(owner, next, unit);
    const place = await tenancyOf(next, unit.id);
    const found = await reportedBefore(next);
    expect(found).toHaveLength(2);
    expect(found).toEqual(expect.arrayContaining([category, other].map(({ id }) => ({ place, categoryId: id }))));
  });

  test("finished requests, own requests and those of people who still live there do not count", async () => {
    const { owner, tenant, unit, tenancy, category, request } = await repair();
    const next = await person("TENANT", "Next");
    await joinUnit(owner, next, unit);
    await report(next, await tenancyOf(next, unit.id), category.id);
    expect(await reportedBefore(next)).toEqual([]);
    expect(await reportedBefore(tenant)).toEqual([]);
    await endTenancy(tenant, tenancy.id);
    expect(await reportedBefore(next)).toHaveLength(1);
    await rejectRequest(owner, request.id, "Not ours");
    expect(await reportedBefore(next)).toEqual([]);
  });

  test("only tenants and owners ask for it", async () => {
    const { plumber } = await repair();
    for (const viewer of [plumber, await person("SUPER_ADMIN")]) await refused(reportedBefore(viewer), "NOT_ALLOWED");
  });

  test("the tenant can report it again, and the owner sees both on the new request until workers are asked", async () => {
    const { owner, next, home, plumber, category, request } = await newTenant("chosen");
    const second = await report(next, home, category.id);
    const elsewhere = await report(next, home, (await trade()).id, "Door");
    const also = async (viewer: Viewer, id: string) => (await requestDetails(viewer, id))!.alsoOpen;
    expect(await also(owner, second.id)).toEqual([{ id: request.id, title: "Leak under the sink" }]);
    expect(await also(owner, elsewhere.id)).toEqual([]);
    // The repair is under way: this is no longer the moment to ask whether it is needed.
    expect(await also(owner, request.id)).toEqual([]);
    for (const viewer of [next, await person("SUPER_ADMIN")]) expect(await also(viewer, second.id)).toEqual([]);
    await startWork(plumber, request.id);
    await rejectRequest(owner, second.id, "Already reported, the plumber comes on Tuesday");
    expect(await also(owner, second.id)).toEqual([]);
  });
});
