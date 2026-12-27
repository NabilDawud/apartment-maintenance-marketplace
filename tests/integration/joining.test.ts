import { beforeAll, describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { Form } from "@/server/form";
import { buildingDetails, joinRequests, ownerBuildings, tenantUnits } from "@/server/queries/properties";
import { requestDetails } from "@/server/queries/requests";
import { askToJoin, decideMembership, decideOwnership, endTenancy, returnUnit, withdrawJoinRequest } from "@/server/services/memberships";
import { cancelRequest, createRequest } from "@/server/services/requests";
import { switchOff, switchOn } from "@/server/services/people";
import { addUnits, archiveBuilding, archiveUnit, createBuilding, renewCode, updateUnit } from "@/server/services/properties";
import { home, joinUnit, person, refused, region, repair, told, trade } from "./world";

const pending = (tenant: Viewer) => db.membershipRequest.findFirstOrThrow({ where: { tenantId: tenant.id, state: "PENDING" } });

describe("joining a unit", () => {
  let place: Awaited<ReturnType<typeof home>>;
  beforeAll(async () => void (place = await home()));

  test("the code works in small letters, with spaces and dashes", async () => {
    const code = place.unit.joinCode.toLowerCase();
    for (const typed of [code, ` ${code} `, `${code.slice(0, 4)}-${code.slice(4)}`, `${code.slice(0, 4)} ${code.slice(4)}`]) {
      const tenant = await person("TENANT");
      await askToJoin(tenant, typed);
      expect((await tenantUnits(tenant)).pending).toHaveLength(1);
    }
  });

  test("a wrong code and a building's code are explained", async () => {
    const tenant = await person("TENANT");
    await refused(askToJoin(tenant, "NOPE-NOPE"), "CODE_NOT_FOUND", "code");
    await refused(askToJoin(tenant, place.building.joinCode), "BUILDING_CODE", "code");
  });

  test("only tenants and owners can ask", async () => {
    await refused(askToJoin(await person("WORKER"), place.unit.joinCode), "NOT_ALLOWED");
    await refused(askToJoin(await person("SUPER_ADMIN"), place.unit.joinCode), "NOT_ALLOWED");
  });

  test("asking twice, or for a unit you already rent, is refused", async () => {
    const tenant = await person("TENANT");
    await askToJoin(tenant, place.secondUnit.joinCode);
    await refused(askToJoin(tenant, place.secondUnit.joinCode), "ALREADY_ASKED", "code");
    await refused(askToJoin(place.tenant, place.unit.joinCode), "ALREADY_MEMBER", "code");
  });

  test("two approvals at the same time make one tenancy", async () => {
    const tenant = await person("TENANT");
    await askToJoin(tenant, place.secondUnit.joinCode);
    const request = await pending(tenant);
    const results = await Promise.allSettled([decideMembership(place.owner, request.id, "APPROVED"), decideMembership(place.owner, request.id, "APPROVED")]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await db.tenancy.count({ where: { tenantId: tenant.id, endedAt: null } })).toBe(1);
    await refused(decideMembership(place.owner, request.id, "REJECTED"), "ALREADY_DECIDED");
  });

  test("a rejected tenant is told and can ask again, more than once", async () => {
    const tenant = await person("TENANT");
    for (let round = 0; round < 3; round++) {
      await askToJoin(tenant, place.secondUnit.joinCode);
      await decideMembership(place.owner, (await pending(tenant)).id, "REJECTED");
    }
    expect(await told(tenant)).toEqual(["membershipDecided", "membershipDecided", "membershipDecided"]);
  });

  test("a request can be withdrawn, and only by the person who sent it", async () => {
    const tenant = await person("TENANT");
    await askToJoin(tenant, place.unit.joinCode);
    const request = await pending(tenant);
    await refused(withdrawJoinRequest(await person("TENANT"), request.id), "ALREADY_DECIDED");
    await withdrawJoinRequest(tenant, request.id);
    await refused(decideMembership(place.owner, request.id, "APPROVED"), "ALREADY_DECIDED");
  });

  test("another owner cannot decide", async () => {
    const tenant = await person("TENANT");
    await askToJoin(tenant, place.unit.joinCode);
    await refused(decideMembership(await person("OWNER"), (await pending(tenant)).id, "APPROVED"), "NOT_FOUND");
    await refused(decideMembership(tenant, (await pending(tenant)).id, "APPROVED"), "NOT_ALLOWED");
  });
});

describe("somebody whose account is switched off", () => {
  test.each(["TENANT", "OWNER"] as const)("%s: the request waits until the account is on again", async (role) => {
    const { owner, building, secondUnit } = await home();
    const boss = await person("SUPER_ADMIN");
    const asking = await person(role, "Asking");
    await askToJoin(asking, secondUnit.joinCode);
    const [{ id }] = (await joinRequests(owner)).incoming;
    const decide = role === "TENANT" ? decideMembership : decideOwnership;
    const isLit = async () => (await ownerBuildings(owner)).buildings[0].units.find((unit) => unit.id === secondUnit.id)!.light === "lit";
    const isAsked = async () => (await buildingDetails(owner, building.id))!.units.find((unit) => unit.id === secondUnit.id)!.isAsked;
    expect([await isLit(), await isAsked()]).toEqual([true, true]);

    await switchOff(boss, asking.id, "Fraud");
    expect((await joinRequests(owner)).incoming).toEqual([]);
    expect([await isLit(), await isAsked()]).toEqual([false, false]);
    await refused(decide(owner, id, "APPROVED"), "PERSON_SWITCHED_OFF", "joinRequestId");
    expect(await db.tenancy.count({ where: { unitId: secondUnit.id } })).toBe(0);
    expect((await db.unit.findUniqueOrThrow({ where: { id: secondUnit.id } })).ownerId).toBe(owner.id);

    await switchOn(boss, asking.id);
    expect([await isLit(), await isAsked()]).toEqual([true, true]);
    expect((await joinRequests(owner)).incoming).toMatchObject([{ id }]);
    await decide(owner, id, "APPROVED");
    expect((await joinRequests(owner)).incoming).toEqual([]);
  });

  test("they get an answer too when the unit is archived", async () => {
    const { owner, secondUnit } = await home();
    const tenant = await person("TENANT");
    await askToJoin(tenant, secondUnit.joinCode);
    await switchOff(await person("SUPER_ADMIN"), tenant.id, "Fraud");
    await archiveUnit(owner, secondUnit.id);
    expect(await db.membershipRequest.count({ where: { unitId: secondUnit.id, state: "PENDING" } })).toBe(0);
  });
});

describe("a new code for a unit", () => {
  const codeOf = async (id: string) => (await db.unit.findUniqueOrThrow({ where: { id } })).joinCode;

  test("ends the old one, and tenants and people who already asked stay", async () => {
    const { owner, tenant, unit } = await home();
    const [early, late] = [await person("TENANT"), await person("TENANT")];
    await askToJoin(early, unit.joinCode);
    await renewCode(owner, unit.id, unit.joinCode);
    const code = await codeOf(unit.id);
    expect(code).not.toBe(unit.joinCode);
    await refused(askToJoin(late, unit.joinCode), "CODE_NOT_FOUND", "code");
    await askToJoin(late, code);
    expect((await joinRequests(owner)).incoming).toHaveLength(2);
    expect((await tenantUnits(tenant)).tenancies).toHaveLength(1);
    await decideMembership(owner, (await pending(early)).id, "APPROVED");
    expect((await tenantUnits(early)).tenancies).toHaveLength(1);
  });

  test("only replaces the code on the screen, not a newer one", async () => {
    const { owner, unit } = await home();
    const results = await Promise.allSettled([renewCode(owner, unit.id, unit.joinCode), renewCode(owner, unit.id, unit.joinCode)]);
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    const code = await codeOf(unit.id);
    await refused(renewCode(owner, unit.id, unit.joinCode), "CODE_CHANGED");
    expect(await codeOf(unit.id)).toBe(code);
  });

  test("is only for the owner of the unit", async () => {
    const { owner, tenant, secondUnit } = await home();
    const landlord = await person("OWNER");
    await refused(renewCode(landlord, secondUnit.id, secondUnit.joinCode), "NOT_FOUND");
    await refused(renewCode(tenant, secondUnit.id, secondUnit.joinCode), "NOT_ALLOWED");
    await askToJoin(landlord, secondUnit.joinCode);
    await decideOwnership(owner, (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id } })).id, "APPROVED");
    await refused(renewCode(owner, secondUnit.id, secondUnit.joinCode), "NOT_FOUND");
    await renewCode(landlord, secondUnit.id, secondUnit.joinCode);
    expect(await codeOf(secondUnit.id)).not.toBe(secondUnit.joinCode);
  });

  test("is not for an archived unit", async () => {
    const { owner, secondUnit } = await home();
    await archiveUnit(owner, secondUnit.id);
    await refused(renewCode(owner, secondUnit.id, secondUnit.joinCode), "NOT_FOUND");
  });
});

describe("leaving a unit", () => {
  test("a former tenant cannot report problems there, and can come back", async () => {
    const { owner, tenant, unit, tenancy } = await home();
    const category = await trade();
    const report = () => createRequest(tenant, { tenancyId: tenancy.id, categoryId: category.id, title: "Leak", description: "Leak", urgency: "NORMAL" });
    await refused(endTenancy(await person("OWNER"), tenancy.id), "NOT_FOUND");
    await endTenancy(owner, tenancy.id);
    await refused(report(), "INVALID_CHOICE", "place");
    await refused(endTenancy(owner, tenancy.id), "ALREADY_DECIDED");
    expect(await told(tenant)).toContain("tenancyEnded");
    await joinUnit(owner, tenant, unit);
    expect((await tenantUnits(tenant)).tenancies).toHaveLength(1);
  });

  test("a tenant can leave, and the owner is told", async () => {
    const { owner, tenant, tenancy } = await home();
    await endTenancy(tenant, tenancy.id);
    expect((await tenantUnits(tenant)).tenancies).toHaveLength(0);
    expect(await told(owner)).toContain("tenantLeft");
  });

  test("before that, the tenant and the owner see which requests are still open", async () => {
    const { owner, tenant, building, unit, tenancy, category, request } = await repair("finished");
    const report = (title: string) => createRequest(tenant, { tenancyId: tenancy.id, categoryId: category.id, title, description: "Broken", urgency: "NORMAL" });
    const door = await report("Door");
    await cancelRequest(tenant, (await report("Window")).id, null);
    const open = [{ id: request.id, title: "Leak under the sink" }, { id: door.id, title: "Door" }];
    expect((await tenantUnits(tenant)).tenancies[0].requests).toEqual(open);
    const units = async () => (await buildingDetails(owner, building.id))!.units;
    expect((await units()).find(({ id }) => id === unit.id)!.tenancies[0].requests).toEqual(open);

    const landlord = await person("OWNER");
    await askToJoin(landlord, unit.joinCode);
    await decideOwnership(owner, (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id } })).id, "APPROVED");
    expect((await ownerBuildings(landlord)).others[0].tenancies[0].requests).toEqual(open);
    // Who rents the unit now is no longer the business of the building's owner.
    expect((await units()).find(({ id }) => id === unit.id)!.tenancies).toEqual([]);
  });
});

describe("handing a unit to another owner", () => {
  test("someone can be rejected twice, then approved, and the others are told", async () => {
    const { owner, unit } = await home();
    const [first, second] = [await person("OWNER", "First"), await person("OWNER", "Second")];
    const ask = async (who: Viewer) => {
      await askToJoin(who, unit.joinCode);
      return (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: who.id, state: "PENDING" } })).id;
    };
    await decideOwnership(owner, await ask(first), "REJECTED");
    await decideOwnership(owner, await ask(first), "REJECTED");
    const [mine] = [await ask(first), await ask(second)];
    expect((await joinRequests(owner)).incoming).toHaveLength(2);
    await decideOwnership(owner, mine, "APPROVED");
    expect((await db.unit.findUniqueOrThrow({ where: { id: unit.id } })).ownerId).toBe(first.id);
    expect((await joinRequests(owner)).incoming).toHaveLength(0);
    expect(await told(second)).toEqual(["unitOwnershipDecided"]);
    await refused(askToJoin(first, unit.joinCode), "ALREADY_OWNER", "code");
    // The unit moves on once more: the person who loses it is told.
    await decideOwnership(owner, await ask(second), "APPROVED");
    expect(await told(first)).toContain("unitMoved");
    expect(await told(owner)).not.toContain("unitMoved");
  });

  test("the tenants who live there read who the new owner is", async () => {
    const { owner, tenant, unit, tenancy } = await home();
    const [neighbour, asking, buyer] = [await person("TENANT"), await person("TENANT"), await person("OWNER", "Samira")];
    await joinUnit(owner, neighbour, unit);
    await askToJoin(asking, unit.joinCode);
    await endTenancy(neighbour, (await db.tenancy.findFirstOrThrow({ where: { tenantId: neighbour.id } })).id);
    const ask = async () => {
      await askToJoin(buyer, unit.joinCode);
      return (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: buyer.id, state: "PENDING" } })).id;
    };
    await decideOwnership(owner, await ask(), "REJECTED");
    expect(await told(tenant)).not.toContain("unitOwnerChanged");
    await decideOwnership(owner, await ask(), "APPROVED");
    const { parameters } = await db.notification.findFirstOrThrow({ where: { recipientId: tenant.id, messageKey: "unitOwnerChanged" } });
    expect(parameters).toMatchObject({ personName: "Samira", unitLabel: unit.label, buildingName: "Olive Tower" });
    expect((await tenantUnits(tenant)).tenancies[0]).toMatchObject({ id: tenancy.id, unit: { owner: { name: "Samira" } } });
    for (const viewer of [neighbour, asking]) expect(await told(viewer)).not.toContain("unitOwnerChanged");
  });
});

describe("giving a unit back to the owner of the building", () => {
  async function handed() {
    const world = await repair("reported");
    const landlord = await person("OWNER", "Samira");
    await askToJoin(landlord, world.unit.joinCode);
    await decideOwnership(world.owner, (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id } })).id, "APPROVED");
    return { ...world, landlord };
  }
  const news = async (viewer: Viewer, messageKey: string) => (await db.notification.findMany({ where: { recipientId: viewer.id, messageKey }, orderBy: { createdAt: "asc" } })).map(({ parameters }) => parameters);
  const names = { unitLabel: "1", buildingName: "Olive Tower" };

  test.each(["the owner of the unit", "the owner of the building"])("%s can do it, and the others are told", async (who) => {
    const { owner, landlord, tenant, tenancy, unit, request } = await handed();
    const isGiven = who === "the owner of the unit";
    expect(await returnUnit(isGiven ? landlord : owner, unit.id)).toBe(isGiven);

    expect((await db.unit.findUniqueOrThrow({ where: { id: unit.id } })).ownerId).toBe(owner.id);
    expect(await news(owner, "unitGivenBack")).toEqual(isGiven ? [{ ...names, actorName: "Samira" }] : []);
    expect(await news(landlord, "unitTakenBack")).toEqual(isGiven ? [] : [{ ...names, actorName: "Owner" }]);
    expect(await news(tenant, "unitOwnerChanged")).toEqual([{ ...names, personName: "Samira" }, { ...names, personName: "Owner" }]);
    // The tenant and the open request stay, and now wait for the owner of the building.
    expect((await tenantUnits(tenant)).tenancies[0]).toMatchObject({ id: tenancy.id, unit: { owner: { name: "Owner" } } });
    expect((await ownerBuildings(landlord)).others).toEqual([]);
    expect(await requestDetails(landlord, request.id)).toBeNull();
    expect((await requestDetails(owner, request.id))?.can.findWorker).toBe(true);
    for (const viewer of [owner, landlord]) await refused(returnUnit(viewer, unit.id), viewer === owner ? "ALREADY_DECIDED" : "NOT_FOUND");
  });

  test("it can happen again, and is announced each time", async () => {
    const { owner, landlord, unit } = await handed();
    await returnUnit(owner, unit.id);
    await askToJoin(landlord, unit.joinCode);
    await decideOwnership(owner, (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id, state: "PENDING" } })).id, "APPROVED");
    await returnUnit(owner, unit.id);
    expect(await news(landlord, "unitTakenBack")).toHaveLength(2);
  });

  test("nobody else can, and both at the same moment count once", async () => {
    const { owner, landlord, tenant, unit, secondUnit } = await handed();
    await refused(returnUnit(await person("OWNER"), unit.id), "NOT_FOUND");
    await refused(returnUnit(tenant, unit.id), "NOT_ALLOWED");
    await refused(returnUnit(owner, secondUnit.id), "ALREADY_DECIDED");
    const results = await Promise.allSettled([returnUnit(owner, unit.id), returnUnit(landlord, unit.id)]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(await news(tenant, "unitOwnerChanged")).toHaveLength(2);
  });

  test("then the unit and the building can be archived", async () => {
    const { owner, building, landlord, secondUnit } = await handed();
    await askToJoin(landlord, secondUnit.joinCode);
    await decideOwnership(owner, (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id, state: "PENDING" } })).id, "APPROVED");
    await refused(archiveUnit(owner, secondUnit.id), "UNIT_IN_USE");
    await returnUnit(owner, secondUnit.id);
    await archiveUnit(owner, secondUnit.id);
    expect((await buildingDetails(owner, building.id))!.units).toHaveLength(1);
  });
});

describe("buildings and units", () => {
  const details = async () => ({ name: "Cedar House", address: "1 Main Street", area: "Nablus", regionId: await region(), canManageUnitRequests: false });

  test("several units are added at once, and a repeated name is explained", async () => {
    const owner = await person("OWNER");
    const building = await createBuilding(owner, await details(), null);
    await addUnits(owner, building.id, { labels: ["1", "2", "2", "3"], type: "APARTMENT", floor: "1" });
    expect(await db.unit.count({ where: { buildingId: building.id } })).toBe(3);
    await expect(addUnits(owner, building.id, { labels: ["3", "4"], type: "APARTMENT", floor: null })).rejects.toMatchObject({ code: "LABEL_TAKEN", detail: "3" });
    expect(await db.unit.count({ where: { buildingId: building.id } })).toBe(3);
    await refused(addUnits(await person("OWNER"), building.id, { labels: ["9"], type: "SHOP", floor: null }), "NOT_FOUND");
  });

  test("a unit with a tenant stays; an empty one can be archived and restored with a new code", async () => {
    const { owner, building, unit, secondUnit, tenancy } = await home();
    await refused(archiveUnit(owner, unit.id), "UNIT_IN_USE");
    await refused(archiveBuilding(owner, building.id), "BUILDING_IN_USE");
    await archiveUnit(owner, secondUnit.id);
    await refused(askToJoin(await person("TENANT"), secondUnit.joinCode), "CODE_NOT_FOUND");
    await addUnits(owner, building.id, { labels: [secondUnit.label], type: "SHOP", floor: null });
    const restored = await db.unit.findUniqueOrThrow({ where: { id: secondUnit.id } });
    expect(restored).toMatchObject({ archivedAt: null, type: "SHOP" });
    expect(restored.joinCode).not.toBe(secondUnit.joinCode);
    await refused(updateUnit(owner, secondUnit.id, { label: unit.label, type: "SHOP", floor: null }), "LABEL_TAKEN", "label");
    await endTenancy(owner, tenancy.id);
    await archiveBuilding(owner, building.id);
    expect(await db.unit.count({ where: { buildingId: building.id, archivedAt: null } })).toBe(0);
  });

  test("the name of an archived unit can be used again for another one", async () => {
    const { owner, building, secondUnit } = await home();
    const third = { buildingId_label: { buildingId: building.id, label: "3" } };
    await addUnits(owner, building.id, { labels: ["3"], type: "APARTMENT", floor: null });
    const { id } = await db.unit.findUniqueOrThrow({ where: third });
    await archiveUnit(owner, secondUnit.id);
    await updateUnit(owner, id, { label: secondUnit.label, type: "APARTMENT", floor: null });
    expect((await db.unit.findUniqueOrThrow({ where: { id } })).label).toBe(secondUnit.label);
    // The old unit keeps its history under a name that says when it was archived.
    const old = await db.unit.findUniqueOrThrow({ where: { id: secondUnit.id } });
    expect(old.label).toMatch(/^2 \(\d{4}-\d{2}-\d{2}\)$/);
    expect(old.archivedAt).not.toBeNull();
    // Saving a unit under its own name is not a repeated name.
    await updateUnit(owner, id, { label: secondUnit.label, type: "SHOP", floor: "0" });
  });

  test("a name can be used again as often as units with it are archived on the same day", async () => {
    const { owner, building } = await home();
    const ids: string[] = [];
    for (const label of ["a", "b", "c", "d"]) {
      await addUnits(owner, building.id, { labels: [label], type: "APARTMENT", floor: null });
      const { id } = await db.unit.findUniqueOrThrow({ where: { buildingId_label: { buildingId: building.id, label } } });
      await updateUnit(owner, id, { label: "5", type: "APARTMENT", floor: null });
      if (label !== "d") await archiveUnit(owner, id);
      ids.push(id);
    }
    const labels = await Promise.all(ids.map(async (id) => (await db.unit.findUniqueOrThrow({ where: { id } })).label.replace(/\d{4}-\d{2}-\d{2}/, "day")));
    expect(labels).toEqual(["5 (day)", "5 (day, 2)", "5 (day, 3)", "5"]);
  });

  test("people who are waiting for an archived unit get an answer", async () => {
    const { owner, building, unit, secondUnit, tenancy } = await home();
    const [tenant, buyer, late] = [await person("TENANT"), await person("OWNER"), await person("TENANT")];
    await askToJoin(tenant, secondUnit.joinCode);
    await askToJoin(buyer, secondUnit.joinCode);
    await askToJoin(late, unit.joinCode);
    await archiveUnit(owner, secondUnit.id);
    expect((await tenantUnits(tenant)).pending).toHaveLength(0);
    expect(await told(tenant)).toEqual(["membershipDecided"]);
    expect(await told(buyer)).toEqual(["unitOwnershipDecided"]);
    expect((await joinRequests(owner)).incoming).toHaveLength(1);
    await endTenancy(owner, tenancy.id);
    await archiveBuilding(owner, building.id);
    expect(await told(late)).toEqual(["membershipDecided"]);
  });
});

test("“٢” and “2” are the same unit", async () => {
  const { owner, building, unit } = await home();
  const typed = (labels: string) => {
    const data = new FormData();
    data.set("labels", labels);
    return { labels: new Form(data).someLabels("labels", 20), type: "APARTMENT" as const, floor: null };
  };
  await refused(addUnits(owner, building.id, typed("٢")), "LABEL_TAKEN", "labels");
  await refused(updateUnit(owner, unit.id, { label: typed("٢").labels[0], type: "APARTMENT", floor: null }), "LABEL_TAKEN", "label");
  expect(await addUnits(owner, building.id, typed("٣, 3"))).toBe(1);
});
