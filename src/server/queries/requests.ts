import type { Prisma, RequestStatus } from "@prisma/client";
import { isDayPassed } from "@/domain/dates";
import { PAGE_ROWS, pageOf } from "@/domain/lists";
import { placeValue, type Place } from "@/domain/places";
import { canCloseWithoutAnswer, FINISHED, isOpen, isStartLate, nextStep, RUNNING, tenantStateOf, type FlowState } from "@/domain/request-flow";
import { activeJob, assertRole, isAvailable, visibleComments, visibleRequests, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import type { RequestEvent } from "@/server/events";
import { photosOf } from "./photos";
import { workerRecords } from "./workers";

const PAGE = 20;

const rowSelect = {
  id: true,
  title: true,
  status: true,
  urgency: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, code: true, nameAr: true, nameEn: true } },
  unit: { select: { id: true, label: true, type: true, floor: true, building: { select: { id: true, name: true } } } },
  building: { select: { id: true, name: true } },
  tenant: { select: { name: true } },
  tenancy: { select: { endedAt: true } },
  procurements: {
    where: { state: "OPEN" },
    select: {
      mode: true,
      deadline: true,
      offers: { where: { state: "SUBMITTED" }, select: { totalAgorot: true, validUntil: true, createdAt: true, worker: { select: { status: true, user: { select: { isActive: true } } } } } },
    },
  },
  workOrders: { where: activeJob, select: { assignedAt: true, schedule: true, completedAt: true, worker: { select: { user: { select: { name: true, isActive: true } } } } } },
} satisfies Prisma.MaintenanceRequestSelect;

type Row = Prisma.MaintenanceRequestGetPayload<{ select: typeof rowSelect }> & { canAnswer: boolean };

/**
 * Adds to each request whether somebody can still answer its open round: an approved worker who was asked and has not
 * declined. In a round for everyone also one without an invitation, who was approved or came to the trade or the area later.
 * The database answers this for the whole list, so no worker is loaded. The rules are those of `availableWorker` and `openToTradeOf`.
 */
async function withAnswers<Found extends { id: string; procurements: unknown[] }>(found: Found[]): Promise<(Found & { canAnswer: boolean })[]> {
  const open = found.filter(({ procurements }) => procurements.length).map(({ id }) => id);
  const answerable = open.length
    ? await db.$queryRaw<{ id: string }[]>`
        SELECT request."id"
        FROM "Procurement" tender
        JOIN "MaintenanceRequest" request ON request."id" = tender."requestId"
        LEFT JOIN "Unit" unit ON unit."id" = request."unitId"
        JOIN "Building" building ON building."id" = COALESCE(unit."buildingId", request."buildingId")
        WHERE tender."state" = 'OPEN' AND request."id" = ANY(${open}) AND (
          EXISTS (
            SELECT 1 FROM "TenderInvitation" asked
            JOIN "WorkerProfile" worker ON worker."id" = asked."workerId" AND worker."status" = 'APPROVED'
            JOIN "User" person ON person."id" = worker."id" AND person."isActive"
            WHERE asked."procurementId" = tender."id" AND asked."response" <> 'DECLINED'
          )
          OR tender."mode" = 'PUBLIC' AND EXISTS (
            SELECT 1 FROM "WorkerCategory" trade
            JOIN "WorkerProfile" worker ON worker."id" = trade."workerId" AND worker."status" = 'APPROVED'
            JOIN "User" person ON person."id" = worker."id" AND person."isActive"
            WHERE trade."categoryId" = request."categoryId"
              AND (building."regionId" IS NULL OR EXISTS (SELECT 1 FROM "WorkerServiceArea" near WHERE near."workerId" = worker."id" AND near."areaId" = building."regionId"))
              AND NOT EXISTS (SELECT 1 FROM "TenderInvitation" asked WHERE asked."procurementId" = tender."id" AND asked."workerId" = worker."id")
          )
        )`
    : [];
  const ids = new Set(answerable.map(({ id }) => id));
  return found.map((row) => ({ ...row, canAnswer: ids.has(row.id) }));
}

const turnOf = { TENANT: "tenant", OWNER: "manager", WORKER: "worker", SUPER_ADMIN: null } as const;

function openTender({ canAnswer, procurements: [tender] }: Row, now: Date) {
  if (!tender) return null;
  const offers = tender.offers.filter((offer) => offer.validUntil > now && isAvailable(offer.worker));
  return {
    prices: offers.map((offer) => offer.totalAgorot),
    firstOfferAt: offers.length ? new Date(Math.min(...offers.map((offer) => offer.createdAt.getTime()))) : null,
    offers: offers.length,
    lapsedOffers: tender.offers.length - offers.length,
    canAnswer,
    isPublic: tender.mode === "PUBLIC",
    deadline: tender.deadline,
  };
}

/** The day the worker wanted to come. */
const plannedDay = (schedule: string | null | undefined) => (schedule && !Number.isNaN(Date.parse(schedule)) ? new Date(schedule) : null);

function flowOf(row: Row, now: Date): FlowState {
  const [job] = row.workOrders;
  return {
    status: row.status,
    tender: openTender(row, now),
    completedAt: job ? (job.completedAt ?? row.updatedAt) : null,
    tenant: tenantStateOf(row.tenancy),
    job: job ? { chosenAt: job.assignedAt, plannedFor: plannedDay(job.schedule), isGone: !job.worker.user.isActive } : null,
  };
}

function toRow(viewer: Viewer, row: Row, now: Date) {
  const flow = flowOf(row, now);
  // Only the owner sees "no answer, you can close it" and "not started yet, you can replace the worker".
  // For the tenant it stays their turn to answer, and for the worker to start. But nobody waits for people who are gone.
  const { who, step } = nextStep(viewer.role === "OWNER" ? flow : { ...flow, completedAt: now, job: flow.job?.isGone ? flow.job : null }, now);
  const { prices = [], lapsedOffers = 0, firstOfferAt = null, deadline = null } = openTender(row, now) ?? {};
  // Offers and days that pass do not change the request, all other steps do.
  const began = step === "chooseOffer" ? firstOfferAt : step === "noOffers" ? deadline : step === "tenantGone" ? (row.tenancy?.endedAt ?? null) : null;
  const { id, code, nameAr, nameEn } = row.category;
  const { unit } = row;
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    urgency: row.urgency,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    /** When this step began: since then the request has been waiting. */
    since: began && began > row.updatedAt ? began : row.updatedAt,
    category: { id, code, nameAr, nameEn },
    /** Null when it is about the shared parts of the building. */
    unit: unit && { id: unit.id, label: unit.label, type: unit.type, floor: unit.floor },
    // A request always has one of the two places.
    building: (unit?.building ?? row.building)!,
    tenantName: row.tenant?.name ?? null,
    workerName: row.workOrders[0]?.worker.user.name ?? null,
    step,
    /** The worker should have started by now. */
    isLate: isStartLate(flow, now),
    who,
    mine: who === turnOf[viewer.role],
    offers: prices.length,
    lapsedOffers,
    lowestOffer: viewer.role === "OWNER" && prices.length ? Math.min(...prices) : null,
  };
}

export type RequestRow = ReturnType<typeof toRow>;

const byAttention = (a: RequestRow, b: RequestRow) =>
  Number(b.mine) - Number(a.mine) || Number(b.urgency === "URGENT") - Number(a.urgency === "URGENT") || b.updatedAt.getTime() - a.updatedAt.getTime() || (a.id < b.id ? -1 : 1);

// Several can be saved at the same moment. The id keeps their order, so that no page repeats or skips one.
const latest = [{ updatedAt: "desc" }, { id: "asc" }] satisfies Prisma.MaintenanceRequestOrderByWithRelationInput[];

const isUnfinished = { status: { notIn: FINISHED } } satisfies Prisma.MaintenanceRequestWhereInput;

/** All requests that are not finished: first those waiting for this person, then urgent ones, then the latest. */
export async function openRequests(viewer: Viewer, place?: Place) {
  return openRows(viewer, place ?? {});
}

/** One page of these requests. */
export async function openPage(viewer: Viewer, page = 1, place?: Place) {
  if (viewer.role !== "SUPER_ADMIN") return pageOf(await openRequests(viewer, place), page);
  // Nothing waits for administrators, so the database can sort. They see every building, too many to load for one page.
  const now = new Date();
  const rows = await db.maintenanceRequest.findMany({
    where: { AND: [isUnfinished, place ?? {}] },
    select: rowSelect,
    orderBy: [{ urgency: "desc" }, ...latest],
    skip: (page - 1) * PAGE_ROWS,
    take: PAGE_ROWS + 1,
  });
  return { rows: (await withAnswers(rows.slice(0, PAGE_ROWS))).map((row) => toRow(viewer, row, now)), hasMore: rows.length > PAGE_ROWS };
}

/** For administrators: the open requests that somebody else is part of. */
export async function openRequestsOf(viewer: Viewer, person: Viewer) {
  assertRole(viewer, "SUPER_ADMIN");
  return person.role === "SUPER_ADMIN" ? [] : openRows(viewer, visibleRequests(person));
}

async function openRows(viewer: Viewer, only: Prisma.MaintenanceRequestWhereInput) {
  const now = new Date();
  const rows = await db.maintenanceRequest.findMany({
    where: { AND: [visibleRequests(viewer), isUnfinished, only] },
    select: rowSelect,
  });
  return (await withAnswers(rows)).map((row) => toRow(viewer, row, now)).sort(byAttention);
}

export async function finishedRequests(viewer: Viewer, page = 1, place?: Place) {
  const now = new Date();
  const rows = await db.maintenanceRequest.findMany({
    where: { AND: [visibleRequests(viewer), { status: { in: FINISHED } }, place ?? {}] },
    select: rowSelect,
    orderBy: latest,
    skip: (page - 1) * PAGE,
    take: PAGE + 1,
  });
  return { rows: (await withAnswers(rows.slice(0, PAGE))).map((row) => toRow(viewer, row, now)), hasMore: rows.length > PAGE };
}

export type FeedItem =
  | { kind: "comment"; id: string; at: Date; author: string; mine: boolean; text: string; isPrivate: boolean; isHidden: boolean; hiddenReason: string | null }
  | { kind: "event"; id: string; at: Date; author: string | null; action: RequestEvent | "REPORTED"; reason: string | null };

const jobEvents: RequestEvent[] = ["WORKER_CHOSEN", "WORK_STARTED", "WORK_FINISHED", "WORK_SENT_BACK", "WORK_CONFIRMED", "TENANT_MOVED_OUT", "REQUEST_CLOSED", "REQUEST_CANCELLED"];

/** `from` is when the job of a worker began: what came before it was between other people. */
async function feedOf(viewer: Viewer, requestId: string, from?: Date): Promise<FeedItem[]> {
  const [comments, events] = await Promise.all([
    db.comment.findMany({
      where: { requestId, ...visibleComments(viewer), createdAt: { gte: from } },
      select: { id: true, text: true, audience: true, createdAt: true, authorId: true, author: { select: { name: true } }, hiddenAt: true, hiddenReason: true },
      orderBy: { createdAt: "asc" },
    }),
    db.auditEvent.findMany({
      where: { resourceType: "REQUEST", resourceId: requestId, timestamp: { gte: from }, ...(viewer.role === "WORKER" ? { action: { in: jobEvents } } : {}) },
      select: { id: true, action: true, reason: true, timestamp: true, actor: { select: { name: true } } },
      orderBy: { timestamp: "asc" },
    }),
  ]);
  return [
    ...comments.map((comment): FeedItem => ({
      kind: "comment",
      id: comment.id,
      at: comment.createdAt,
      author: comment.author.name,
      mine: comment.authorId === viewer.id,
      text: comment.text,
      isPrivate: comment.audience === "TENANT_OWNER",
      isHidden: comment.hiddenAt !== null,
      hiddenReason: comment.hiddenReason,
    })),
    ...events.map((event): FeedItem => ({
      kind: "event",
      id: event.id,
      at: event.timestamp,
      author: event.actor.name,
      action: event.action as RequestEvent,
      reason: event.reason,
    })),
  ];
}

/**
 * Where a problem is already open: the places this person can choose in the form, and the trades.
 * For a tenant only what they can't see themselves: from an earlier tenant, or from the owner before they came.
 * Nothing else about those requests is for them.
 */
export async function reportedBefore(viewer: Viewer): Promise<{ place: string; categoryId: string }[]> {
  assertRole(viewer, "TENANT", "OWNER");
  if (viewer.role === "OWNER") {
    const open = await db.maintenanceRequest.findMany({
      where: { AND: [visibleRequests(viewer), { status: { notIn: FINISHED } }] },
      select: { unitId: true, buildingId: true, categoryId: true },
      distinct: ["unitId", "buildingId", "categoryId"],
    });
    return open.map(({ unitId, buildingId, categoryId }) => ({ place: placeValue(unitId ? { unitId } : { buildingId: buildingId! }), categoryId }));
  }
  const homes = await db.tenancy.findMany({ where: { tenantId: viewer.id, endedAt: null }, select: { id: true, unitId: true } });
  const left = await db.maintenanceRequest.findMany({
    where: {
      unitId: { in: homes.map(({ unitId }) => unitId) },
      status: { notIn: FINISHED },
      OR: [{ tenantId: null }, { tenantId: { not: viewer.id }, tenancy: { endedAt: { not: null } } }],
    },
    select: { unitId: true, categoryId: true },
    distinct: ["unitId", "categoryId"],
  });
  return homes.flatMap((home) => left.filter(({ unitId }) => unitId === home.unitId).map(({ categoryId }) => ({ place: home.id, categoryId })));
}

/** Other open requests of the same place and trade. Asked while the owner still decides whether this one is needed. */
async function alsoOpen(viewer: Viewer, { id, status, unit, building, category }: RequestRow) {
  if (viewer.role !== "OWNER" || status !== "SUBMITTED") return [];
  return db.maintenanceRequest.findMany({
    where: { AND: [visibleRequests(viewer), { id: { not: id }, ...(unit ? { unitId: unit.id } : { buildingId: building.id }), categoryId: category.id, status: { notIn: FINISHED } }] },
    select: { id: true, title: true },
    orderBy: { createdAt: "asc" },
  });
}

type Step = { action: RequestEvent; at: Date | null | undefined };

const jobTimes = { assignedAt: true, startedAt: true, completedAt: true, confirmedAt: true } satisfies Prisma.WorkOrderSelect;

const stepsOf = (job: Prisma.WorkOrderGetPayload<{ select: typeof jobTimes }>): Step[] => [
  { action: "WORKER_CHOSEN", at: job.assignedAt },
  { action: "WORK_STARTED", at: job.startedAt },
  { action: "WORK_FINISHED", at: job.completedAt },
  { action: "WORK_CONFIRMED", at: job.confirmedAt },
];

const ending: Partial<Record<RequestStatus, RequestEvent>> = { CLOSED: "REQUEST_CLOSED", CANCELLED: "REQUEST_CANCELLED", REJECTED: "REQUEST_REJECTED" };

/** Steps from before events were recorded, as far as their time was saved. Nobody knows any more who took them. */
function earlierSteps(all: Step[], feed: FeedItem[]) {
  const steps = all.filter((step) => step.at);
  return steps.flatMap(({ action, at }, index): FeedItem[] => {
    // Every step since then has its event. So of several rounds of offers, the last ones are recorded.
    const recorded = feed.filter((item) => item.kind === "event" && item.action === action).length;
    const isRecorded = recorded >= steps.slice(index).filter((step) => step.action === action).length;
    return isRecorded || !at ? [] : [{ kind: "event", id: `${action} ${at.toISOString()}`, at, author: null, action, reason: null }];
  });
}

const offerSelect = {
  id: true,
  version: true,
  workerId: true,
  totalAgorot: true,
  scopeInclusions: true,
  assumptions: true,
  duration: true,
  proposedDate: true,
  validUntil: true,
  updatedFields: true,
  createdAt: true,
  updatedAt: true,
  worker: { select: { status: true, user: { select: { name: true, isActive: true } } } },
  messages: { select: { id: true, message: true, createdAt: true, authorId: true, author: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.OfferSelect;

/** A hidden rating is there only for the person who wrote it. */
function ratingFor(feedback: { rating: number; comment: string | null; hiddenAt: Date | null } | null, isAuthor: boolean) {
  if (!feedback || (feedback.hiddenAt && !isAuthor)) return null;
  return { rating: feedback.rating, comment: feedback.comment, isHidden: feedback.hiddenAt !== null };
}

/** The open round with its offers, cheapest first. Only for the people who manage the request. */
async function openRound(viewer: Viewer, requestId: string) {
  const tender = await db.procurement.findFirst({
    where: { requestId, state: "OPEN" },
    select: {
      id: true,
      mode: true,
      sanitizedBrief: true,
      deadline: true,
      openedAt: true,
      invitations: { select: { workerId: true, response: true, worker: { select: { user: { select: { name: true } } } } } },
      offers: { where: { state: "SUBMITTED" }, select: offerSelect, orderBy: { totalAgorot: "asc" } },
    },
  });
  if (!tender) return null;
  const records = await workerRecords(tender.offers.map((offer) => offer.workerId));
  const now = new Date();
  return {
    id: tender.id,
    isPublic: tender.mode === "PUBLIC",
    brief: tender.sanitizedBrief ?? "",
    deadline: tender.deadline,
    isLate: tender.deadline !== null && tender.deadline <= now,
    openedAt: tender.openedAt,
    invited: tender.invitations.map((invitation) => ({ id: invitation.workerId, name: invitation.worker.user.name, response: invitation.response })),
    offers: tender.offers.map(({ worker, messages, ...offer }) => ({
      ...offer,
      workerName: worker.user.name,
      isExpired: offer.validUntil <= now,
      isDayPassed: offer.proposedDate !== null && isDayPassed(offer.proposedDate, now),
      isAvailable: isAvailable(worker),
      /** The page of a worker whose account is switched off does not exist. */
      hasPage: worker.user.isActive,
      record: records.get(offer.workerId)!,
      messages: messages.map(({ authorId, author, ...message }) => ({ ...message, mine: authorId === viewer.id, author: author.name })),
    })),
  };
}

export type OpenRound = NonNullable<Awaited<ReturnType<typeof openRound>>>;
export type OfferDetails = OpenRound["offers"][number];

/** One request with everything this person may see and do. Null when it is not theirs. */
export async function requestDetails(viewer: Viewer, requestId: string) {
  const now = new Date();
  const found = await db.maintenanceRequest.findFirst({
    where: { AND: [{ id: requestId }, visibleRequests(viewer)] },
    select: {
      ...rowSelect,
      description: true,
      unit: {
        select: {
          id: true,
          label: true,
          type: true,
          floor: true,
          owner: { select: { id: true, name: true } },
          building: { select: { id: true, name: true, address: true, area: true, ownerId: true, regionId: true, region: { select: { id: true, nameAr: true, nameEn: true } } } },
        },
      },
      building: { select: { id: true, name: true, address: true, area: true, ownerId: true, regionId: true, region: { select: { id: true, nameAr: true, nameEn: true } }, owner: { select: { id: true, name: true } } } },
      createdById: true,
      tenantId: true,
      creator: { select: { name: true } },
      workOrders: {
        where: activeJob,
        select: {
          ...jobTimes,
          workerId: true,
          amountAgorot: true,
          scope: true,
          schedule: true,
          duration: true,
          completionNotes: true,
          closedAt: true,
          worker: { select: { status: true, user: { select: { name: true, isActive: true } } } },
          tenantFeedback: { select: { tenantId: true, rating: true, comment: true, hiddenAt: true } },
          // Two owners can handle a request. Each reads and gives their own rating.
          ownerFeedback: { where: { ownerId: viewer.id }, select: { rating: true, comment: true, hiddenAt: true } },
        },
      },
    },
  });
  if (!found) return null;

  const [withAnswer] = await withAnswers([found]);
  const row = toRow(viewer, withAnswer, now);
  const [order] = found.workOrders;
  const isOwner = viewer.role === "OWNER";
  const isTenant = viewer.role === "TENANT";
  const isWorker = viewer.role === "WORKER";
  const [round, feed, others, rounds, pastJobs, photos] = await Promise.all([
    isOwner ? openRound(viewer, requestId) : null,
    feedOf(viewer, requestId, isWorker ? order.assignedAt : undefined),
    alsoOpen(viewer, row),
    db.procurement.findMany({ where: { requestId }, orderBy: { roundNumber: "asc" }, select: { openedAt: true, title: true, sanitizedBrief: true } }),
    isWorker ? [] : db.workOrder.findMany({ where: { requestId, endedAt: { not: null } }, orderBy: { assignedAt: "asc" }, select: jobTimes }),
    photosOf(viewer, requestId),
  ]);
  const { status } = found;
  const endedAt = isOpen(status) ? null : (order?.closedAt ?? found.updatedAt);
  const movedOutAt = found.tenancy?.endedAt ?? null;
  const tenant = tenantStateOf(found.tenancy);
  const isFromTenant = found.createdById === found.tenantId;
  // It is a step of this repair when it happened before the end, and for a worker not before their job.
  const leftMeanwhile = movedOutAt && !(endedAt && movedOutAt >= endedAt) && !(isWorker && movedOutAt < order.assignedAt);
  const steps: Step[] = [
    ...rounds.map(({ openedAt }): Step => ({ action: "TENDER_OPENED", at: openedAt })),
    ...[...pastJobs, ...(order ? [order] : [])].flatMap(stepsOf),
    ...(leftMeanwhile ? [{ action: "TENANT_MOVED_OUT", at: movedOutAt } as const] : []),
    { action: ending[status] ?? "REQUEST_CLOSED", at: endedAt },
  ];
  const earlier = earlierSteps(isWorker ? steps.filter(({ action }) => jobEvents.includes(action)) : steps, feed);
  const plannedFor = plannedDay(order?.schedule);
  const owner = (found.unit?.owner ?? found.building!.owner);
  const lastRound = rounds.at(-1);
  const reported: FeedItem = { kind: "event", id: found.id, at: found.createdAt, author: found.creator.name, action: "REPORTED", reason: null };

  return {
    ...row,
    description: found.description,
    photos,
    ownerName: owner.name,
    /** Then the name says nothing new. The owner of the building reads whose unit it is. */
    ownsPlace: owner.id === viewer.id,
    /** What workers would read when the owner asks them: the texts of the last round, or those of the request. */
    forWorkers: isOwner ? { title: lastRound?.title ?? found.title, brief: lastRound?.sanitizedBrief ?? found.description } : null,
    tenant,
    /** Otherwise an owner reported it. */
    isFromTenant,
    /** Since when nobody waits for the tenant any more. It no longer matters when the request is finished. */
    movedOutAt: isOpen(status) ? movedOutAt : null,
    building: (found.unit?.building ?? found.building)!,
    alsoOpen: others,
    round,
    feed: [reported, ...[...feed, ...earlier].sort((a, b) => a.at.getTime() - b.at.getTime())],
    times: {
      reported: found.createdAt,
      offers: rounds[0]?.openedAt ?? null,
      chosen: order?.assignedAt ?? null,
      working: order?.startedAt ?? null,
      confirming: order?.completedAt ?? null,
      done: endedAt,
    },
    work: order
      ? {
          workerId: order.workerId,
          workerName: order.worker.user.name,
          // The price is between the owner who pays it and the worker who gets it.
          amountAgorot: isOwner || isWorker ? order.amountAgorot : null,
          scope: order.scope,
          date: plannedFor,
          isDayPassed: status === "ASSIGNED" && plannedFor !== null && isDayPassed(plannedFor, now),
          duration: order.duration,
          notes: order.completionNotes,
          ratings: {
            tenant: ratingFor(order.tenantFeedback, order.tenantFeedback?.tenantId === viewer.id),
            owner: ratingFor(order.ownerFeedback[0], true),
          },
          /** The worker may finish this job, but gets no new ones. Only the owner decides whether that is all right. */
          isSuspended: isOwner && RUNNING.includes(status) && order.worker.status === "SUSPENDED" && order.worker.user.isActive,
        }
      : null,
    can: {
      findWorker: isOwner && (status === "SUBMITTED" || (status === "PROCUREMENT" && !round)),
      reject: isOwner && isFromTenant && status === "SUBMITTED",
      cancel: isOwner
        ? (["SUBMITTED", "PROCUREMENT", "ASSIGNED", "IN_PROGRESS"] as string[]).includes(status)
        : isTenant && isFromTenant && (["SUBMITTED", "PROCUREMENT"] as string[]).includes(status),
      takeBack: isOwner && RUNNING.includes(status),
      giveBack: isWorker && RUNNING.includes(status),
      start: isWorker && status === "ASSIGNED",
      finish: isWorker && status === "IN_PROGRESS",
      confirm: isTenant && status === "AWAITING_TENANT_CONFIRMATION",
      sendBack: (isTenant || (isOwner && tenant !== "here")) && status === "AWAITING_TENANT_CONFIRMATION",
      close: isOwner && (status === "TENANT_CONFIRMED" || canCloseWithoutAnswer(flowOf(withAnswer, now), now)),
      rate: Boolean(
        order && ((isTenant && !order.tenantFeedback && (["TENANT_CONFIRMED", "CLOSED"] as string[]).includes(status)) || (isOwner && !order.ownerFeedback.length && status === "CLOSED")),
      ),
      comment: viewer.role !== "SUPER_ADMIN",
      /** Without a tenant there is nobody to have a private word with. */
      choosePrivacy: (isOwner || isTenant) && tenant !== "none" && Boolean(order),
      /** Hide comments, and show them again. */
      moderate: viewer.role === "SUPER_ADMIN",
      /** Add photos, and take them back. */
      changePhotos: found.createdById === viewer.id && status === "SUBMITTED",
    },
  };
}

/** The tender of a job that this worker had. Its page stays open for them and says how the job ended. */
export async function pastJob(viewer: Viewer, requestId: string) {
  const job = await db.workOrder.findFirst({
    where: { requestId, workerId: viewer.id, endedAt: { not: null } },
    orderBy: { endedAt: "desc" },
    select: { acceptedOfferId: true },
  });
  const offer = job && (await db.offer.findUnique({ where: { id: job.acceptedOfferId }, select: { procurementId: true } }));
  return offer?.procurementId ?? null;
}

export type RequestDetails = NonNullable<Awaited<ReturnType<typeof requestDetails>>>;
