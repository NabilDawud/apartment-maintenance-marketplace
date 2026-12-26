import type { Prisma, UnitType } from "@prisma/client";
import { compareLabels } from "@/domain/facade";
import type { Place } from "@/domain/places";
import { FINISHED } from "@/domain/request-flow";
import { managedUnits, assertRole, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { openRequests, type RequestRow } from "./requests";

/** lit: something there waits for you. busy: someone else is on it. dark: nothing open. */
export type Light = "lit" | "busy" | "dark";

type UnitFields = { id: string; label: string; type: UnitType; floor: string | null };
type State = { light: Light; href: string };

type OpenHere = State & { count: number };

export type FacadeUnit = UnitFields & State & { requests: OpenHere };
/** `shared` is for the door: the stairs, the roof, the lift. Null for people who don't take care of them. */
export type FacadeBuilding = { id: string; name: string; units: FacadeUnit[]; shared: OpenHere | null };

/** What is open in one place, and where to read about it. */
function openAt(place: Place, rows: RequestRow[], details: string): OpenHere {
  const open = rows.filter((row) => ("unitId" in place ? row.unit?.id === place.unitId : !row.unit && row.building.id === place.buildingId));
  const all = "unitId" in place ? `/requests?unit=${place.unitId}` : `/requests?building=${place.buildingId}`;
  return {
    count: open.length,
    light: open.some((row) => row.mine) ? "lit" : open.length ? "busy" : "dark",
    href: !open.length ? details : open.length === 1 ? `/requests/${open[0].id}` : all,
  };
}

/** A window shows the most urgent thing about its unit: first what waits for this person, then what waits for others. */
function windowOf({ id, label, type, floor }: UnitFields, rows: RequestRow[], details: string, joining?: State): FacadeUnit {
  const requests = openAt({ unitId: id }, rows, details);
  const states = [requests, ...(joining ? [joining] : [])];
  const { light, href } = states.find((state) => state.light === "lit") ?? states.find((state) => state.light === "busy") ?? { light: "dark" as const, href: details };
  return { id, label, type, floor, light, href, requests };
}

function byBuilding(units: (FacadeUnit & { building: { id: string; name: string } })[]): FacadeBuilding[] {
  const ids = [...new Set(units.map((unit) => unit.building.id))];
  return ids.map((id) => {
    const inside = units.filter((unit) => unit.building.id === id);
    return { id, name: inside[0].building.name, units: inside, shared: null };
  });
}

const byLabel = (a: { label: string }, b: { label: string }) => compareLabels(a.label, b.label);
/** What is still open when somebody moves out. */
const stillOpen = { where: { status: { notIn: FINISHED } }, select: { id: true, title: true }, orderBy: { createdAt: "asc" } } satisfies Prisma.Tenancy$requestsArgs;
/** The people who rent a unit now. */
const currentTenants = {
  where: { endedAt: null },
  select: { id: true, startedAt: true, tenant: { select: { name: true } }, requests: stillOpen },
  orderBy: { startedAt: "asc" },
} satisfies Prisma.Unit$tenanciesArgs;

const unitFields = { id: true, label: true, type: true, floor: true } as const;

// Who answers a request to join: the unit's owner decides about tenants, the building's owner about unit owners.
// Somebody whose account is switched off waits until it is on again.
const tenantsAsking = (owner: Viewer) => ({ state: "PENDING", tenant: { isActive: true }, unit: { ownerId: owner.id, archivedAt: null } }) satisfies Prisma.MembershipRequestWhereInput;
const ownersAsking = (owner: Viewer) => ({ state: "PENDING", applicant: { isActive: true }, unit: { building: { ownerId: owner.id }, archivedAt: null } }) satisfies Prisma.UnitOwnershipRequestWhereInput;
const askingCount = (owner: Viewer) => ({ select: { memberships: { where: tenantsAsking(owner) }, ownershipRequests: { where: ownersAsking(owner) } } });

type AskedUnit = UnitFields & { _count: { memberships: number; ownershipRequests: number } };

/** An owner's window. Somebody who asks to join waits for the owner, so it is lit, and leads to the answer. */
function ownerWindow(unit: AskedUnit, rows: RequestRow[], details: string) {
  const isAsked = unit._count.memberships + unit._count.ownershipRequests > 0;
  return { ...windowOf(unit, rows, details, isAsked ? { light: "lit", href: "/properties#asking" } : undefined), isAsked };
}

/** The owner's street: each building with its windows, and units they own in other buildings, as a list and by building. */
export async function ownerBuildings(viewer: Viewer, rows?: RequestRow[]) {
  assertRole(viewer, "OWNER");
  const [open, buildings, others] = await Promise.all([
    rows ?? openRequests(viewer),
    db.building.findMany({
      where: { ownerId: viewer.id, archivedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true, address: true, units: { where: { archivedAt: null }, select: { ...unitFields, _count: askingCount(viewer) } } },
    }),
    db.unit.findMany({
      where: { ownerId: viewer.id, archivedAt: null, building: { ownerId: { not: viewer.id }, archivedAt: null } },
      orderBy: { building: { name: "asc" } },
      select: {
        ...unitFields,
        _count: askingCount(viewer),
        joinCode: true,
        building: { select: { id: true, name: true, address: true, canManageUnitRequests: true } },
        tenancies: currentTenants,
      },
    }),
  ]);
  const elsewhere = others.map((unit) => ({ ...unit, ...ownerWindow(unit, open, "/properties") }));
  return {
    buildings: buildings.map((building) => ({ ...building, shared: openAt({ buildingId: building.id }, open, `/properties/${building.id}#shared`), units: building.units.map((unit) => ownerWindow(unit, open, `/properties/${building.id}#unit-${unit.id}`)) })),
    others: elsewhere,
    elsewhere: byBuilding(elsewhere),
  };
}

/** Whether anyone rents from this owner yet. */
export async function hasTenants(viewer: Viewer) {
  return (await db.tenancy.count({ where: { endedAt: null, unit: { ownerId: viewer.id } } })) > 0;
}

export type OtherUnit = Awaited<ReturnType<typeof ownerBuildings>>["others"][number];

export async function buildingDetails(viewer: Viewer, buildingId: string) {
  assertRole(viewer, "OWNER");
  const [building, open] = await Promise.all([
    db.building.findFirst({
      where: { id: buildingId, ownerId: viewer.id, archivedAt: null },
      select: {
        id: true,
        name: true,
        address: true,
        area: true,
        regionId: true,
        region: { select: { nameAr: true, nameEn: true } },
        canManageUnitRequests: true,
        units: {
          where: { archivedAt: null },
          select: {
            ...unitFields,
            _count: askingCount(viewer),
            joinCode: true,
            ownerId: true,
            owner: { select: { name: true } },
            tenancies: currentTenants,
          },
        },
      },
    }),
    openRequests(viewer),
  ]);
  if (!building) return null;
  return {
    ...building,
    shared: openAt({ buildingId }, open, "#shared"),
    units: building.units.sort(byLabel).map(({ ownerId, owner, tenancies, ...unit }) => ({
      ...unit,
      ...ownerWindow(unit, open, `#unit-${unit.id}`),
      // Who rents a unit is between its owner and the tenant.
      otherOwner: ownerId === viewer.id ? null : owner.name,
      tenancies: ownerId === viewer.id ? tenancies : [],
    })),
  };
}

export type BuildingDetails = NonNullable<Awaited<ReturnType<typeof buildingDetails>>>;

/** People waiting for this owner's answer, and this owner's own unanswered requests. */
export async function joinRequests(viewer: Viewer) {
  assertRole(viewer, "OWNER");
  const unit = { select: { label: true, building: { select: { name: true } } } } as const;
  const [tenants, owners, sent] = await Promise.all([
    db.membershipRequest.findMany({
      where: tenantsAsking(viewer),
      select: { id: true, submittedAt: true, tenant: { select: { name: true, email: true } }, unit },
      orderBy: { submittedAt: "asc" },
    }),
    db.unitOwnershipRequest.findMany({
      where: ownersAsking(viewer),
      select: { id: true, submittedAt: true, applicant: { select: { name: true, email: true } }, unit },
      orderBy: { submittedAt: "asc" },
    }),
    db.unitOwnershipRequest.findMany({ where: { applicantId: viewer.id, state: "PENDING" }, select: { id: true, submittedAt: true, unit }, orderBy: { submittedAt: "asc" } }),
  ]);
  return {
    incoming: [
      ...tenants.map(({ tenant, ...request }) => ({ ...request, person: tenant, kind: "tenant" as const })),
      ...owners.map(({ applicant, ...request }) => ({ ...request, person: applicant, kind: "owner" as const })),
    ].sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime()),
    sent,
  };
}

export type IncomingJoinRequest = Awaited<ReturnType<typeof joinRequests>>["incoming"][number];

/** Where a tenant lives, and the requests to join they are still waiting on. */
export async function tenantUnits(viewer: Viewer) {
  assertRole(viewer, "TENANT");
  const [tenancies, pending] = await Promise.all([
    db.tenancy.findMany({
      where: { tenantId: viewer.id, endedAt: null },
      orderBy: { startedAt: "desc" },
      select: {
        id: true,
        startedAt: true,
        requests: stillOpen,
        unit: { select: { ...unitFields, owner: { select: { name: true } }, building: { select: { id: true, name: true, address: true } } } },
      },
    }),
    db.membershipRequest.findMany({
      where: { tenantId: viewer.id, state: "PENDING" },
      orderBy: { submittedAt: "desc" },
      select: { id: true, submittedAt: true, unit: { select: { ...unitFields, building: { select: { id: true, name: true } } } } },
    }),
  ]);
  return { tenancies, pending };
}

/** The tenant's windows by building: units they rent, units they left while a request is open there, and units they ask to join. */
export function tenantBuildings({ tenancies, pending }: Awaited<ReturnType<typeof tenantUnits>>, rows: RequestRow[]) {
  const left = rows.flatMap(({ unit, building }) => (unit ? [{ unit: { ...unit, building } }] : []));
  const units = new Map([...tenancies, ...left, ...pending].map(({ unit }) => [unit.id, unit]));
  const asked = new Set(pending.map(({ unit }) => unit.id));
  return byBuilding(
    [...units.values()].map((unit) => ({ ...windowOf(unit, rows, "/properties", asked.has(unit.id) ? { light: "busy", href: "/properties" } : undefined), building: unit.building })),
  );
}

/** Whether a tenant rents more than one unit. The menu then speaks of units. */
export async function hasSeveralUnits(viewer: Viewer) {
  return viewer.role === "TENANT" && (await db.tenancy.count({ where: { tenantId: viewer.id, endedAt: null } })) > 1;
}

/** The place whose requests this person wants to see alone: a unit, or the shared parts of their building. */
export async function placeToFilter(viewer: Viewer, query: { unit?: unknown; building?: unknown }) {
  if (viewer.role !== "OWNER" && viewer.role !== "TENANT") return null;
  if (typeof query.unit === "string") {
    const theirs = viewer.role === "OWNER" ? managedUnits(viewer.id) : { requests: { some: { tenantId: viewer.id } } };
    const found = await db.unit.findFirst({ where: { AND: [{ id: query.unit }, theirs] }, select: { id: true, label: true, building: { select: { name: true } } } });
    return found && { place: { unitId: found.id } as Place, unit: { label: found.label }, building: found.building };
  }
  if (typeof query.building === "string" && viewer.role === "OWNER") {
    const found = await db.building.findFirst({ where: { id: query.building, ownerId: viewer.id }, select: { id: true, name: true } });
    return found && { place: { buildingId: found.id } as Place, unit: null, building: { name: found.name } };
  }
  return null;
}

/** Where an owner can report a problem: units whose requests they handle, and the shared parts of their own buildings. */
export async function placesToReport(viewer: Viewer) {
  assertRole(viewer, "OWNER");
  const [own, units] = await Promise.all([
    db.building.findMany({ where: { ownerId: viewer.id, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.unit.findMany({
      where: { AND: [managedUnits(viewer.id), { archivedAt: null, building: { archivedAt: null } }] },
      orderBy: { building: { name: "asc" } },
      select: { id: true, label: true, building: { select: { id: true, name: true } } },
    }),
  ]);
  const buildings = new Map([...own, ...units.map(({ building }) => building)].map((building) => [building.id, building]));
  return [...buildings.values()].map((building) => ({
    building,
    shared: own.some(({ id }) => id === building.id),
    units: units.filter((unit) => unit.building.id === building.id).map(({ id, label }) => ({ id, label })).sort(byLabel),
  }));
}
