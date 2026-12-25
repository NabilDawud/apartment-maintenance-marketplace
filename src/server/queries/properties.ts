import type { UnitType } from "@prisma/client";
import { compareLabels } from "@/domain/facade";
import { managedUnits, assertRole, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { openRequests, type RequestRow } from "./requests";

/** lit: something there waits for you. busy: someone else is on it. dark: nothing open. */
export type Light = "lit" | "busy" | "dark";

export type FacadeUnit = { id: string; label: string; type: UnitType; floor: string | null; light: Light; open: number; href: string };
export type FacadeBuilding = { id: string; name: string; area: string; units: FacadeUnit[] };

function window(unit: { id: string; label: string; type: UnitType; floor: string | null }, rows: RequestRow[], fallback: string): FacadeUnit {
  const open = rows.filter((row) => row.unit.id === unit.id);
  return {
    id: unit.id,
    label: unit.label,
    type: unit.type,
    floor: unit.floor,
    light: open.some((row) => row.mine) ? "lit" : open.length ? "busy" : "dark",
    open: open.length,
    href: open.length === 1 ? `/requests/${open[0].id}` : open.length ? `/requests?unit=${unit.id}` : fallback,
  };
}

const byLabel = (a: { label: string }, b: { label: string }) => compareLabels(a.label, b.label);
const unitFields = { id: true, label: true, type: true, floor: true } as const;

/** The owner's street: each building with its windows, and units they own in other buildings. */
export async function ownerBuildings(viewer: Viewer, rows?: RequestRow[]) {
  assertRole(viewer, "OWNER");
  const [open, buildings, others] = await Promise.all([
    rows ?? openRequests(viewer),
    db.building.findMany({
      where: { ownerId: viewer.id, archivedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true, address: true, area: true, units: { where: { archivedAt: null }, select: unitFields } },
    }),
    db.unit.findMany({
      where: { ownerId: viewer.id, archivedAt: null, building: { ownerId: { not: viewer.id }, archivedAt: null } },
      orderBy: { building: { name: "asc" } },
      select: {
        ...unitFields,
        joinCode: true,
        building: { select: { name: true, address: true, canManageUnitRequests: true } },
        tenancies: { where: { endedAt: null }, select: { id: true, startedAt: true, tenant: { select: { name: true } } }, orderBy: { startedAt: "asc" } },
      },
    }),
  ]);
  return {
    buildings: buildings.map((building) => ({ ...building, units: building.units.map((unit) => window(unit, open, `/properties/${building.id}#unit-${unit.id}`)) })),
    others: others.map((unit) => ({ ...unit, ...window(unit, open, "/properties") })),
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
            joinCode: true,
            ownerId: true,
            owner: { select: { name: true } },
            tenancies: { where: { endedAt: null }, select: { id: true, startedAt: true, tenant: { select: { name: true } } }, orderBy: { startedAt: "asc" } },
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
      ...window(unit, open, `#unit-${unit.id}`),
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
      where: { state: "PENDING", unit: { ownerId: viewer.id } },
      select: { id: true, submittedAt: true, tenant: { select: { name: true, email: true } }, unit },
      orderBy: { submittedAt: "asc" },
    }),
    db.unitOwnershipRequest.findMany({
      where: { state: "PENDING", unit: { building: { ownerId: viewer.id } } },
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
        unit: { select: { ...unitFields, owner: { select: { name: true } }, building: { select: { name: true, address: true, area: true } } } },
      },
    }),
    db.membershipRequest.findMany({
      where: { tenantId: viewer.id, state: "PENDING" },
      orderBy: { submittedAt: "desc" },
      select: { id: true, submittedAt: true, unit: { select: { label: true, building: { select: { name: true } } } } },
    }),
  ]);
  return { tenancies, pending };
}

/** The label of a unit whose requests this person can filter by. */
export async function managedUnitLabel(viewer: Viewer, unitId: string) {
  if (viewer.role !== "OWNER") return null;
  return db.unit.findFirst({ where: { AND: [{ id: unitId }, managedUnits(viewer.id)] }, select: { id: true, label: true, building: { select: { name: true } } } });
}
