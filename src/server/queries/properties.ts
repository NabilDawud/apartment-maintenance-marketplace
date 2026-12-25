import type { Prisma, UnitType } from "@prisma/client";
import { compareLabels } from "@/domain/facade";
import { FINISHED } from "@/domain/request-flow";
import { managedUnits, assertRole, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { openRequests, type RequestRow } from "./requests";

/** lit: something there waits for you. busy: someone else is on it. dark: nothing open. */
export type Light = "lit" | "busy" | "dark";

type UnitFields = { id: string; label: string; type: UnitType; floor: string | null };
type State = { light: Light; href: string };

export type FacadeUnit = UnitFields & State & { requests: State & { count: number } };
export type FacadeBuilding = { id: string; name: string; units: FacadeUnit[] };

/** A window shows the most urgent thing about its unit: first what waits for this person, then what waits for others. */
function windowOf({ id, label, type, floor }: UnitFields, rows: RequestRow[], details: string, joining?: State): FacadeUnit {
  const open = rows.filter((row) => row.unit.id === id);
  const requests = {
    count: open.length,
    light: open.some((row) => row.mine) ? ("lit" as const) : open.length ? ("busy" as const) : ("dark" as const),
    href: open.length === 1 ? `/requests/${open[0].id}` : `/requests?unit=${id}`,
  };
  const states = [requests, ...(joining ? [joining] : [])];
  const { light, href } = states.find((state) => state.light === "lit") ?? states.find((state) => state.light === "busy") ?? { light: "dark" as const, href: details };
  return { id, label, type, floor, light, href, requests };
}

function byBuilding(units: (FacadeUnit & { building: { id: string; name: string } })[]): FacadeBuilding[] {
  const ids = [...new Set(units.map((unit) => unit.building.id))];
  return ids.map((id) => {
    const inside = units.filter((unit) => unit.building.id === id);
    return { id, name: inside[0].building.name, units: inside };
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
const tenantsAsking = (owner: Viewer) => ({ state: "PENDING", unit: { ownerId: owner.id } }) satisfies Prisma.MembershipRequestWhereInput;
const ownersAsking = (owner: Viewer) => ({ state: "PENDING", unit: { building: { ownerId: owner.id } } }) satisfies Prisma.UnitOwnershipRequestWhereInput;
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
    buildings: buildings.map((building) => ({ ...building, units: building.units.map((unit) => ownerWindow(unit, open, `/properties/${building.id}#unit-${unit.id}`)) })),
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
  const units = new Map([...tenancies, ...rows, ...pending].map(({ unit }) => [unit.id, unit]));
  const asked = new Set(pending.map(({ unit }) => unit.id));
  return byBuilding(
    [...units.values()].map((unit) => ({ ...windowOf(unit, rows, "/properties", asked.has(unit.id) ? { light: "busy", href: "/properties" } : undefined), building: unit.building })),
  );
}

/** Whether a tenant rents more than one unit. The menu then speaks of units. */
export async function hasSeveralUnits(viewer: Viewer) {
  return viewer.role === "TENANT" && (await db.tenancy.count({ where: { tenantId: viewer.id, endedAt: null } })) > 1;
}

/** The label of a unit whose requests this person can filter by. */
export async function unitToFilter(viewer: Viewer, unitId: string) {
  if (viewer.role !== "OWNER" && viewer.role !== "TENANT") return null;
  const theirs = viewer.role === "OWNER" ? managedUnits(viewer.id) : { requests: { some: { tenantId: viewer.id } } };
  return db.unit.findFirst({ where: { AND: [{ id: unitId }, theirs] }, select: { id: true, label: true, building: { select: { name: true } } } });
}
