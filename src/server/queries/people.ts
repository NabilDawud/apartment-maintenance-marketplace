import type { Prisma, Role } from "@prisma/client";
import { cleanName } from "@/domain/text";
import { assertRole, isAvailable, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import type { PersonEvent } from "@/server/events";
import { canSuspend } from "@/server/services/people";
import { openRequestsOf } from "./requests";
import { workerRecords } from "./workers";

const PAGE = 20;
export const MAX_SEARCH = 100;

/** The lists of people: everyone, one role, or everyone who was suspended or switched off. */
export const lists = ["all", "TENANT", "OWNER", "WORKER", "stopped"] as const;
export type List = (typeof lists)[number];

const inList: Record<List, Prisma.UserWhereInput> = {
  all: {},
  TENANT: { role: "TENANT" },
  OWNER: { role: "OWNER" },
  WORKER: { role: "WORKER" },
  stopped: { OR: [{ isActive: false }, { workerProfile: { status: "SUSPENDED" } }] },
};

/** People whose name or email contains the words, the newest accounts first. */
export async function listPeople(viewer: Viewer, { search = "", show = "all", page = 1 }: { search?: string; show?: List; page?: number } = {}) {
  assertRole(viewer, "SUPER_ADMIN");
  // The database reads % and _ as "anything". Somebody who types them means the letters.
  const contains = cleanName(search).slice(0, MAX_SEARCH).replace(/[\\%_]/g, "\\$&");
  const words = { contains, mode: "insensitive" } as const;
  const found = await db.user.findMany({
    where: { AND: [{ role: { not: null } }, inList[show], contains ? { OR: [{ name: words }, { email: words }] } : {}] },
    select: { id: true, name: true, email: true, role: true, isActive: true, workerProfile: { select: { status: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: (page - 1) * PAGE,
    take: PAGE + 1,
  });
  const rows = found.slice(0, PAGE).map(({ role, workerProfile, ...person }) => ({ ...person, role: role as Role, workerStatus: workerProfile?.status ?? null }));
  return { rows, hasMore: found.length > PAGE };
}

export type PersonRow = Awaited<ReturnType<typeof listPeople>>["rows"][number];

/** Every rating of a worker, also hidden ones, with the person who wrote it. */
async function ratingsOf(workerId: string) {
  const query = { where: { workerId }, orderBy: { createdAt: "desc" }, take: 50 } as const;
  const fields = { id: true, rating: true, comment: true, createdAt: true, hiddenAt: true, hiddenReason: true } as const;
  const [tenants, owners] = await Promise.all([
    db.tenantFeedback.findMany({ ...query, select: { ...fields, workOrder: { select: { request: { select: { tenant: { select: { id: true, name: true } } } } } } } }),
    db.ownerFeedback.findMany({ ...query, select: { ...fields, owner: { select: { id: true, name: true } } } }),
  ]);
  return [
    // A tenant can only rate the work on a request of their own, so the request has a tenant.
    ...tenants.map(({ workOrder, ...rating }) => ({ ...rating, by: "tenant" as const, author: workOrder.request.tenant! })),
    ...owners.map(({ owner, ...rating }) => ({ ...rating, by: "owner" as const, author: owner })),
  ]
    .map(({ hiddenAt, ...rating }) => ({ ...rating, isHidden: hiddenAt !== null }))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Everything an administrator needs to decide about somebody. */
export async function personDetails(viewer: Viewer, personId: string) {
  assertRole(viewer, "SUPER_ADMIN");
  const found = await db.user.findUnique({
    where: { id: personId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      workerProfile: {
        select: {
          status: true,
          decisionReason: true,
          categories: { select: { category: { select: { nameAr: true, nameEn: true } } }, orderBy: { category: { displayOrder: "asc" } } },
          serviceAreas: { select: { area: { select: { nameAr: true, nameEn: true } } } },
        },
      },
    },
  });
  if (!found?.role) return null;
  const { workerProfile: profile, role, ...person } = found;
  const [requests, decisions, ratings, records] = await Promise.all([
    openRequestsOf(viewer, { ...person, role }),
    db.auditEvent.findMany({
      where: { resourceType: "PERSON", resourceId: personId },
      select: { id: true, action: true, reason: true, timestamp: true, actor: { select: { name: true } } },
      orderBy: { timestamp: "desc" },
      take: 50,
    }),
    profile ? ratingsOf(personId) : [],
    workerRecords(profile ? [personId] : []),
  ]);
  const isAdmin = role === "SUPER_ADMIN";
  return {
    ...person,
    role,
    worker: profile && {
      status: profile.status,
      reason: profile.decisionReason,
      /** Tenants and owners can open the page of this worker. */
      hasPage: isAvailable({ status: profile.status, user: person }),
      categories: profile.categories.map((item) => item.category),
      areas: profile.serviceAreas.map((item) => item.area),
      ...records.get(personId)!,
    },
    requests,
    ratings,
    decisions: decisions.map(({ action, timestamp, actor, ...decision }) => ({ ...decision, action: action as PersonEvent, at: timestamp, author: actor.name })),
    can: {
      switchOff: !isAdmin && person.isActive,
      switchOn: !isAdmin && !person.isActive,
      suspend: canSuspend(profile?.status),
      reinstate: profile?.status === "SUSPENDED",
    },
  };
}

export type PersonDetails = NonNullable<Awaited<ReturnType<typeof personDetails>>>;
