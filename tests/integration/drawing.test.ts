import { describe, expect, test } from "vitest";
import { db } from "@/server/db";
import { buildingDetails, ownerBuildings, tenantBuildings, tenantUnits, placeToFilter, type FacadeBuilding } from "@/server/queries/properties";
import { openRequests } from "@/server/queries/requests";
import { askToJoin, decideMembership, decideOwnership, endTenancy } from "@/server/services/memberships";
import { createBuilding } from "@/server/services/properties";
import { createRequest } from "@/server/services/requests";
import { home, joinUnit, person, region, repair } from "./world";

const lights = (buildings: Pick<FacadeBuilding, "name" | "units">[]) => buildings.map(({ name, units }) => [name, Object.fromEntries(units.map((unit) => [unit.label, unit.light]))]);

describe("the owner's drawing", () => {
  test("a request to join lights the window of its unit until it is answered", async () => {
    const { owner, building, secondUnit } = await home();
    const tenant = await person("TENANT");
    const drawing = async () => lights((await ownerBuildings(owner)).buildings);
    expect(await drawing()).toEqual([["Olive Tower", { 1: "dark", 2: "dark" }]]);
    await askToJoin(tenant, secondUnit.joinCode);
    expect(await drawing()).toEqual([["Olive Tower", { 1: "dark", 2: "lit" }]]);
    expect((await buildingDetails(owner, building.id))?.units[1]).toMatchObject({ label: "2", light: "lit", href: "/properties#asking", isAsked: true, requests: { count: 0 } });
    await decideMembership(owner, (await db.membershipRequest.findFirstOrThrow({ where: { tenantId: tenant.id } })).id, "REJECTED");
    expect(await drawing()).toEqual([["Olive Tower", { 1: "dark", 2: "dark" }]]);
  });

  test("what waits for the owner is lit, also beside a request that waits for someone else", async () => {
    const { owner, building, unit, request } = await repair("chosen");
    await askToJoin(await person("TENANT"), unit.joinCode);
    expect((await buildingDetails(owner, building.id))?.units[0]).toMatchObject({ light: "lit", href: "/properties#asking", requests: { count: 1, light: "busy", href: `/requests/${request.id}` } });
  });

  test("a unit in someone else's building is in the drawing, and only the person who answers sees the light", async () => {
    const { owner, building, secondUnit } = await home();
    const landlord = await person("OWNER", "Landlord");
    await askToJoin(landlord, secondUnit.joinCode);
    expect(lights((await ownerBuildings(owner)).buildings)).toEqual([["Olive Tower", { 1: "dark", 2: "lit" }]]);
    await decideOwnership(owner, (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id } })).id, "APPROVED");
    expect(lights((await ownerBuildings(landlord)).elsewhere)).toEqual([["Olive Tower", { 2: "dark" }]]);

    await askToJoin(await person("TENANT"), (await db.unit.findUniqueOrThrow({ where: { id: secondUnit.id } })).joinCode);
    expect(lights((await ownerBuildings(landlord)).elsewhere)).toEqual([["Olive Tower", { 2: "lit" }]]);
    expect(lights((await ownerBuildings(owner)).buildings)).toEqual([["Olive Tower", { 1: "dark", 2: "dark" }]]);
    expect((await buildingDetails(owner, building.id))?.units[1]).toMatchObject({ light: "dark", isAsked: false });
  });
});

describe("the tenant's drawing", () => {
  test("shows every unit in its building, and lights the one that waits for the tenant", async () => {
    const { owner, tenant, category, secondUnit, request } = await repair("finished");
    await joinUnit(owner, tenant, secondUnit);
    const cedar = await createBuilding(owner, { name: "Cedar House", address: "3 Sea Road", area: "Jenin", regionId: await region(), canManageUnitRequests: false }, { labels: ["5", "6", "7"], type: "APARTMENT", floor: null });
    const [five, six] = await db.unit.findMany({ where: { buildingId: cedar.id }, orderBy: { label: "asc" } });
    await joinUnit(owner, tenant, five);
    await askToJoin(tenant, six.joinCode);
    const drawing = async () => tenantBuildings(await tenantUnits(tenant), await openRequests(tenant));
    expect(Object.fromEntries(lights(await drawing()))).toEqual({ "Olive Tower": { 1: "lit", 2: "dark" }, "Cedar House": { 5: "dark", 6: "busy" } });
    expect((await drawing()).flatMap(({ units }) => units).find((unit) => unit.light === "lit")).toMatchObject({ href: `/requests/${request.id}` });

    const { id } = await db.tenancy.findFirstOrThrow({ where: { tenantId: tenant.id, unitId: five.id } });
    await createRequest(tenant, { tenancyId: id, categoryId: category.id, title: "Door", description: "It squeaks", urgency: "NORMAL" });
    expect(Object.fromEntries(lights(await drawing()))).toMatchObject({ "Cedar House": { 5: "busy" } });
  });

  test("a window with several requests leads to the requests of its unit", async () => {
    const { owner, tenant, category, tenancy, unit, secondUnit } = await repair();
    await createRequest(tenant, { tenancyId: tenancy.id, categoryId: category.id, title: "Door", description: "It squeaks", urgency: "NORMAL" });
    const [building] = tenantBuildings(await tenantUnits(tenant), await openRequests(tenant));
    expect(building.units[0].href).toBe(`/requests?unit=${unit.id}`);
    expect(await placeToFilter(tenant, { unit: unit.id })).toMatchObject({ place: { unitId: unit.id }, unit: { label: "1" }, building: { name: "Olive Tower" } });
    expect(await placeToFilter(owner, { unit: secondUnit.id })).toMatchObject({ unit: { label: "2" } });
    expect(await placeToFilter(tenant, { unit: secondUnit.id })).toBeNull();
    expect(await placeToFilter(await person("TENANT"), { unit: unit.id })).toBeNull();
    expect(await placeToFilter(tenant, {})).toBeNull();
  });

  test("keeps a unit the tenant has left while a request is open there", async () => {
    const { tenant, tenancy } = await repair("working");
    await endTenancy(tenant, tenancy.id);
    expect(lights(tenantBuildings(await tenantUnits(tenant), await openRequests(tenant)))).toEqual([["Olive Tower", { 1: "busy" }]]);
  });
});
