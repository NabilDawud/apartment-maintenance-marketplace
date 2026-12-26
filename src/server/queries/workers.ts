import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { activeJob, assertRole, availableWorker, isAvailable, visibleRequests, type Viewer } from "@/server/access";
import { db } from "@/server/db";

export type WorkerCard = {
  id: string;
  name: string;
  isAvailable: boolean;
  bio: string | null;
  years: number;
  categories: { id: string; code: string; nameAr: string; nameEn: string }[];
  areas: { id: string; nameAr: string; nameEn: string }[];
  rating: number | null;
  ratings: number;
  completed: number;
};

// No email address here: owners and tenants reach workers through offers and job comments.
const cardSelect = {
  id: true,
  bio: true,
  status: true,
  user: { select: { name: true, isActive: true } },
  categories: { select: { yearsOfExperience: true, category: { select: { id: true, code: true, nameAr: true, nameEn: true } } }, orderBy: { category: { displayOrder: "asc" } } },
  serviceAreas: { select: { area: { select: { id: true, nameAr: true, nameEn: true } } }, orderBy: { area: { code: "asc" } } },
} satisfies Prisma.WorkerProfileSelect;

/** Ratings and finished jobs for a set of workers, in three grouped queries. */
export async function workerRecords(workerIds: string[]) {
  const where = { workerId: { in: workerIds }, hiddenAt: null };
  const totals = { _sum: { rating: true }, _count: true } as const;
  const [tenants, owners, orders] = await Promise.all([
    db.tenantFeedback.groupBy({ by: ["workerId"], where, ...totals }),
    db.ownerFeedback.groupBy({ by: ["workerId"], where, ...totals }),
    db.workOrder.groupBy({ by: ["workerId"], where: { ...activeJob, workerId: { in: workerIds }, request: { status: { in: ["TENANT_CONFIRMED", "CLOSED"] } } }, _count: true }),
  ]);
  return new Map(
    workerIds.map((id) => {
      const given = [...tenants, ...owners].filter((row) => row.workerId === id);
      const ratings = given.reduce((sum, row) => sum + row._count, 0);
      const stars = given.reduce((sum, row) => sum + (row._sum.rating ?? 0), 0);
      return [id, { rating: ratings ? stars / ratings : null, ratings, completed: orders.find((row) => row.workerId === id)?._count ?? 0 }];
    }),
  );
}

const yearsOf = (profile: { categories: { yearsOfExperience: number }[] }) => Math.max(0, ...profile.categories.map((item) => item.yearsOfExperience));

async function cards(where: Prisma.WorkerProfileWhereInput): Promise<WorkerCard[]> {
  const workers = await db.workerProfile.findMany({ where, select: cardSelect, orderBy: { user: { name: "asc" } } });
  const records = await workerRecords(workers.map((worker) => worker.id));
  return workers.map((worker) => ({
    id: worker.id,
    name: worker.user.name,
    isAvailable: isAvailable(worker),
    bio: worker.bio,
    years: yearsOf(worker),
    categories: worker.categories.map((item) => item.category),
    areas: worker.serviceAreas.map((item) => item.area),
    ...records.get(worker.id)!,
  }));
}

/** Approved workers, best rated first. */
export async function listWorkers(viewer: Viewer, categoryId?: string) {
  assertRole(viewer, "OWNER", "TENANT", "SUPER_ADMIN");
  const found = await cards({ ...availableWorker, ...(categoryId ? { categories: { some: { categoryId } } } : {}) });
  return found.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.completed - a.completed);
}

/** An approved worker. Owners can also open the page of a worker who sent them an offer and is being checked again. */
export async function workerPage(viewer: Viewer, workerId: string) {
  assertRole(viewer, "OWNER", "TENANT", "SUPER_ADMIN");
  const sentAnOffer = { user: { isActive: true }, offers: { some: { procurement: { request: visibleRequests(viewer) } } } };
  const [card] = await cards({ id: workerId, OR: [availableWorker, ...(viewer.role === "OWNER" ? [sentAnOffer] : [])] });
  if (!card) return null;
  // What an administrator has not read yet stays hidden.
  const unchecked = card.isAvailable ? {} : { bio: null, years: 0, categories: [], areas: [] };
  return { ...card, ...unchecked, reviews: await reviewsOf(workerId) };
}

export async function reviewsOf(workerId: string) {
  const query = { where: { workerId, hiddenAt: null }, select: { id: true, rating: true, comment: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 30 } as const;
  const [tenants, owners] = await Promise.all([db.tenantFeedback.findMany(query), db.ownerFeedback.findMany(query)]);
  return [...tenants.map((item) => ({ ...item, by: "tenant" as const })), ...owners.map((item) => ({ ...item, by: "owner" as const }))].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

/** The areas of Gaza, for workers and for buildings. */
export async function activeAreas() {
  return db.serviceArea.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, nameAr: true, nameEn: true } });
}

export async function activeCategories() {
  return db.serviceCategory.findMany({ where: { isActive: true }, orderBy: { displayOrder: "asc" }, select: { id: true, code: true, nameAr: true, nameEn: true } });
}

/** The worker's own profile, with the reason if changes were requested. */
export async function ownProfile(viewer: Viewer) {
  assertRole(viewer, "WORKER");
  const [profile, categories, areas, records, reviews] = await Promise.all([
    db.workerProfile.findUnique({
      where: { id: viewer.id },
      select: {
        bio: true,
        status: true,
        decisionReason: true,
        decisionTime: true,
        categories: { select: { categoryId: true, yearsOfExperience: true } },
        serviceAreas: { select: { areaId: true } },
      },
    }),
    activeCategories(),
    activeAreas(),
    workerRecords([viewer.id]),
    reviewsOf(viewer.id),
  ]);
  // Earlier versions of the app kept the reason when the worker had already sent a changed profile.
  if (profile?.status === "PENDING_REVIEW") profile.decisionReason = null;
  return { profile, categories, areas, record: records.get(viewer.id)!, reviews };
}

/** What `submitProfile` saves of every version. */
const snapshot = z.object({ bio: z.string().nullable(), yearsOfExperience: z.number(), categories: z.array(z.object({ id: z.string() })) });

/** Profiles waiting for an administrator, oldest first. `revision` is the version on screen, `before` the approved one, as far as it differs. */
export async function pendingProfiles(viewer: Viewer) {
  assertRole(viewer, "SUPER_ADMIN");
  const profiles = await db.workerProfile.findMany({
    where: { status: "PENDING_REVIEW" },
    orderBy: { submittedAt: "asc" },
    select: { ...cardSelect, user: { select: { name: true, email: true } }, submittedAt: true, submittedRevision: true, approvedRevision: true },
  });
  const [approved, trades] = await Promise.all([
    db.workerSubmission.findMany({
      where: { OR: profiles.flatMap(({ id, approvedRevision }) => (approvedRevision === null ? [] : [{ workerId: id, revision: approvedRevision }])) },
      select: { workerId: true, snapshotData: true },
    }),
    // Also those that are switched off by now.
    db.serviceCategory.findMany({ orderBy: { displayOrder: "asc" }, select: { id: true, nameAr: true, nameEn: true } }),
  ]);
  /** Areas are left out: they need no check. Null when the approved version was not saved. */
  const before = (profile: (typeof profiles)[number]) => {
    const { data } = snapshot.safeParse(approved.find(({ workerId }) => workerId === profile.id)?.snapshotData);
    if (!data) return null;
    const had = data.categories.map(({ id }) => id);
    const has = profile.categories.map(({ category }) => category.id);
    const sameTrades = had.length === has.length && had.every((id) => has.includes(id));
    return {
      categories: sameTrades ? null : trades.filter(({ id }) => had.includes(id)),
      years: data.yearsOfExperience === yearsOf(profile) ? null : data.yearsOfExperience,
      bio: (data.bio ?? "") === (profile.bio ?? "") ? null : (data.bio ?? ""),
    };
  };
  return profiles.map((profile) => ({
    id: profile.id,
    name: profile.user.name,
    email: profile.user.email,
    bio: profile.bio,
    years: yearsOf(profile),
    categories: profile.categories.map((item) => item.category),
    areas: profile.serviceAreas.map((item) => item.area),
    submittedAt: profile.submittedAt,
    revision: profile.submittedRevision ?? 0,
    approvedBefore: profile.approvedRevision !== null,
    before: before(profile),
  }));
}
