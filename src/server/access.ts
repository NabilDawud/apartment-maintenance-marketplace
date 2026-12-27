import type { Prisma, ProfileStatus, Role } from "@prisma/client";
import { DomainError } from "@/domain/errors";

export type Viewer = { id: string; name: string; email: string; role: Role };

/** Transactions and the plain client both work as a data source for the services. */
export type Tx = Prisma.TransactionClient;

export function assertRole(viewer: Viewer, ...roles: Role[]) {
  if (!roles.includes(viewer.role)) throw new DomainError("NOT_ALLOWED");
}

/** Units whose requests this owner manages: their own, and those in their buildings when the building allows it. */
export function managedUnits(ownerId: string): Prisma.UnitWhereInput {
  return { OR: [{ ownerId }, { building: { ownerId, canManageUnitRequests: true } }] };
}

/** What managersOf has to know about a request. */
export const withManagers = {
  unit: { select: { ownerId: true, building: { select: { ownerId: true, canManageUnitRequests: true } } } },
  building: { select: { ownerId: true } },
} satisfies Prisma.MaintenanceRequestSelect;

type Managed = { unit: { ownerId: string; building: { ownerId: string; canManageUnitRequests: boolean } } | null; building: { ownerId: string } | null };

/** The people who manage a request. The counterpart of what visibleRequests says about owners. */
export function managersOf({ unit, building }: Managed) {
  if (unit) return [...new Set([unit.ownerId, ...(unit.building.canManageUnitRequests ? [unit.building.ownerId] : [])])];
  return building ? [building.ownerId] : [];
}

/** The job of the worker who has it now. Jobs that were taken or given back stay saved, with the reason. */
export const activeJob = { endedAt: null } satisfies Prisma.WorkOrderWhereInput;

/** Requests this person may open. Pages and actions both go through here. */
export function visibleRequests(viewer: Viewer): Prisma.MaintenanceRequestWhereInput {
  switch (viewer.role) {
    case "TENANT":
      return { tenantId: viewer.id };
    case "OWNER":
      return { OR: [{ unit: managedUnits(viewer.id) }, { building: { ownerId: viewer.id } }] };
    case "WORKER":
      return { workOrders: { some: { ...activeJob, workerId: viewer.id } } };
    case "SUPER_ADMIN":
      return {};
  }
}

/** Buildings where this worker works. One without an area counts for everybody. */
const nearTo = (workerId: string): Prisma.BuildingWhereInput => ({ OR: [{ regionId: null }, { region: { workerAreas: { some: { workerId } } } }] });

const openToTradeOf = (workerId: string): Prisma.ProcurementWhereInput => ({
  mode: "PUBLIC",
  request: { category: { workerCategories: { some: { workerId } } }, OR: [{ unit: { building: nearTo(workerId) } }, { building: nearTo(workerId) }] },
});

/**
 * Open tenders an approved worker may answer: invited, open to everyone in one of their trades and areas, or with an offer
 * from them. The owner can still choose that offer when the worker has left the area, so the worker can still change it or take it back.
 * Not the ones where they had the job already: the owner can invite them again in a new round.
 */
export function openTendersFor(workerId: string): Prisma.ProcurementWhereInput {
  return {
    state: "OPEN",
    request: { status: "PROCUREMENT" },
    offers: { none: { workerId, state: "DECLINED" } },
    OR: [{ invitations: { some: { workerId } } }, { offers: { some: { workerId } } }, openToTradeOf(workerId)],
  };
}

/** Tenders whose page a worker can open, also when they are over: the worker was asked, or sent an offer. */
export function tendersKnownTo(workerId: string, isApproved: boolean): Prisma.ProcurementWhereInput {
  return { state: { not: "DRAFT" }, OR: [{ invitations: { some: { workerId } } }, { offers: { some: { workerId } } }, ...(isApproved ? [openToTradeOf(workerId)] : [])] };
}

/**
 * Photos this person may open: those of the requests they may open. Workers who can send an offer also get the ones
 * the owner chose for them, only while the offers are open.
 */
export function visiblePhotos(viewer: Viewer, isApproved: boolean): Prisma.PhotoWhereInput {
  const ofRequests = { request: visibleRequests(viewer) };
  const forOffers = { forWorkers: true, request: { procurements: { some: openTendersFor(viewer.id) } } };
  return { removedAt: null, url: { not: null }, OR: [ofRequests, ...(viewer.role === "WORKER" && isApproved ? [forOffers] : [])] };
}

/** Workers who can take jobs: approved, and with an account that is switched on. */
export const availableWorker = { status: "APPROVED", user: { isActive: true } } satisfies Prisma.WorkerProfileWhereInput;

/** The same rule for a worker who is already loaded. */
export const isAvailable = (worker: { status: ProfileStatus; user: { isActive: boolean } }) => worker.status === "APPROVED" && worker.user.isActive;

/** Comments an administrator may read, and so also hide. Private notes stay between tenant and owner. */
export const sharedComments = { audience: "JOB_PARTICIPANTS" } satisfies Prisma.CommentWhereInput;

/** Workers and administrators see only what is shared with the job. Hidden comments are there only for administrators. */
export function visibleComments(viewer: Viewer): Prisma.CommentWhereInput {
  if (viewer.role === "SUPER_ADMIN") return sharedComments;
  return { hiddenAt: null, ...(viewer.role === "WORKER" ? sharedComments : {}) };
}
