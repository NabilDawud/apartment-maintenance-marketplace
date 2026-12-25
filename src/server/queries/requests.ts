import type { Prisma, RequestStatus } from "@prisma/client";
import { isDayPassed } from "@/domain/dates";
import { canCloseWithoutAnswer, FINISHED, isOpen, nextStep, type FlowState } from "@/domain/request-flow";
import { availableWorker, isAvailable, visibleComments, visibleRequests, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import type { RequestEvent } from "@/server/events";
import { workerRecords } from "./workers";

const PAGE = 20;

const rowSelect = {
  id: true,
  title: true,
  status: true,
  urgency: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, code: true, nameAr: true, nameEn: true, workerCategories: { where: { worker: availableWorker }, select: { workerId: true } } } },
  unit: { select: { id: true, label: true, type: true, floor: true, building: { select: { id: true, name: true } } } },
  tenant: { select: { name: true } },
  tenancy: { select: { endedAt: true } },
  procurements: {
    where: { state: "OPEN" },
    select: {
      mode: true,
      deadline: true,
      offers: { where: { state: "SUBMITTED" }, select: { totalAgorot: true, validUntil: true, worker: { select: { status: true, user: { select: { isActive: true } } } } } },
      invitations: { where: { worker: availableWorker }, select: { workerId: true, response: true } },
    },
  },
  workOrders: { select: { completedAt: true, worker: { select: { user: { select: { name: true } } } } } },
} satisfies Prisma.MaintenanceRequestSelect;

type Row = Prisma.MaintenanceRequestGetPayload<{ select: typeof rowSelect }>;

const turnOf = { TENANT: "tenant", OWNER: "manager", WORKER: "worker", SUPER_ADMIN: null } as const;

function openTender({ category, procurements: [tender] }: Row, now: Date) {
  if (!tender) return null;
  const isPublic = tender.mode === "PUBLIC";
  const asked = new Set(tender.invitations.map((invitation) => invitation.workerId));
  const prices = tender.offers.filter((offer) => offer.validUntil > now && isAvailable(offer.worker)).map((offer) => offer.totalAgorot);
  return {
    prices,
    offers: prices.length,
    lapsedOffers: tender.offers.length - prices.length,
    // Someone who was asked and has not declined. In an open round also workers without an invitation: they were approved later.
    canAnswer: tender.invitations.some(({ response }) => response !== "DECLINED") || (isPublic && category.workerCategories.some(({ workerId }) => !asked.has(workerId))),
    isPublic,
    deadline: tender.deadline,
  };
}

function flowOf(row: Row, now: Date): FlowState {
  return {
    status: row.status,
    tender: openTender(row, now),
    completedAt: row.workOrders[0] ? (row.workOrders[0].completedAt ?? row.updatedAt) : null,
    tenancyEnded: row.tenancy.endedAt !== null,
  };
}

function toRow(viewer: Viewer, row: Row, now: Date) {
  // Only the owner sees "no answer, you can close it". For the tenant it stays their turn to answer.
  const flow = viewer.role === "OWNER" ? flowOf(row, now) : { ...flowOf(row, now), completedAt: now, tenancyEnded: false };
  const { who, step } = nextStep(flow, now);
  const { prices = [], lapsedOffers = 0 } = openTender(row, now) ?? {};
  const { id, code, nameAr, nameEn } = row.category;
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    urgency: row.urgency,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    category: { id, code, nameAr, nameEn },
    unit: row.unit,
    tenantName: row.tenant.name,
    workerName: row.workOrders[0]?.worker.user.name ?? null,
    step,
    who,
    mine: who === turnOf[viewer.role],
    offers: prices.length,
    lapsedOffers,
    lowestOffer: viewer.role === "OWNER" && prices.length ? Math.min(...prices) : null,
  };
}

export type RequestRow = ReturnType<typeof toRow>;

const byAttention = (a: RequestRow, b: RequestRow) =>
  Number(b.mine) - Number(a.mine) || Number(b.urgency === "URGENT") - Number(a.urgency === "URGENT") || b.updatedAt.getTime() - a.updatedAt.getTime();

/** Requests that are not finished: first those waiting for this person, then urgent ones, then the latest. */
export async function openRequests(viewer: Viewer, unitId?: string) {
  const now = new Date();
  const rows = await db.maintenanceRequest.findMany({
    where: { AND: [visibleRequests(viewer), { status: { notIn: FINISHED } }, unitId ? { unitId } : {}] },
    select: rowSelect,
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  return rows.map((row) => toRow(viewer, row, now)).sort(byAttention);
}

export async function finishedRequests(viewer: Viewer, page = 1, unitId?: string) {
  const now = new Date();
  const rows = await db.maintenanceRequest.findMany({
    where: { AND: [visibleRequests(viewer), { status: { in: FINISHED } }, unitId ? { unitId } : {}] },
    select: rowSelect,
    orderBy: { updatedAt: "desc" },
    skip: (page - 1) * PAGE,
    take: PAGE + 1,
  });
  return { rows: rows.slice(0, PAGE).map((row) => toRow(viewer, row, now)), hasMore: rows.length > PAGE };
}

export type FeedItem =
  | { kind: "comment"; id: string; at: Date; author: string; mine: boolean; text: string; isPrivate: boolean }
  | { kind: "event"; id: string; at: Date; author: string | null; action: RequestEvent | "REPORTED"; reason: string | null };

const jobEvents: RequestEvent[] = ["WORKER_CHOSEN", "WORK_STARTED", "WORK_FINISHED", "WORK_SENT_BACK", "WORK_CONFIRMED", "REQUEST_CLOSED", "REQUEST_CANCELLED"];

async function feedOf(viewer: Viewer, requestId: string): Promise<FeedItem[]> {
  const [comments, events] = await Promise.all([
    db.comment.findMany({
      where: { requestId, ...visibleComments(viewer) },
      select: { id: true, text: true, audience: true, createdAt: true, authorId: true, author: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.auditEvent.findMany({
      where: { resourceType: "REQUEST", resourceId: requestId, ...(viewer.role === "WORKER" ? { action: { in: jobEvents } } : {}) },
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

type Step = { action: RequestEvent; at: Date | null | undefined };

const ending: Partial<Record<RequestStatus, RequestEvent>> = { CLOSED: "REQUEST_CLOSED", CANCELLED: "REQUEST_CANCELLED", REJECTED: "REQUEST_REJECTED" };

/** Steps from before events were recorded, as far as their time was saved. Nobody knows any more who took them. */
function earlierSteps(steps: Step[], feed: FeedItem[]) {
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
          owner: { select: { name: true } },
          building: { select: { id: true, name: true, address: true, area: true } },
        },
      },
      workOrders: {
        select: {
          workerId: true,
          amountAgorot: true,
          scope: true,
          schedule: true,
          duration: true,
          completionNotes: true,
          assignedAt: true,
          startedAt: true,
          completedAt: true,
          confirmedAt: true,
          closedAt: true,
          worker: { select: { user: { select: { name: true } } } },
          tenantFeedback: { select: { rating: true, comment: true } },
          ownerFeedback: { select: { rating: true, comment: true } },
        },
      },
    },
  });
  if (!found) return null;

  const row = toRow(viewer, found, now);
  const [order] = found.workOrders;
  const isOwner = viewer.role === "OWNER";
  const isTenant = viewer.role === "TENANT";
  const isWorker = viewer.role === "WORKER";
  const [round, feed, rounds] = await Promise.all([
    isOwner ? openRound(viewer, requestId) : null,
    feedOf(viewer, requestId),
    db.procurement.findMany({ where: { requestId }, orderBy: { roundNumber: "asc" }, select: { openedAt: true } }),
  ]);
  const { status } = found;
  const endedAt = isOpen(status) ? null : (order?.closedAt ?? found.updatedAt);
  const steps: Step[] = [
    ...rounds.map(({ openedAt }): Step => ({ action: "TENDER_OPENED", at: openedAt })),
    { action: "WORKER_CHOSEN", at: order?.assignedAt },
    { action: "WORK_STARTED", at: order?.startedAt },
    { action: "WORK_FINISHED", at: order?.completedAt },
    { action: "WORK_CONFIRMED", at: order?.confirmedAt },
    { action: ending[status] ?? "REQUEST_CLOSED", at: endedAt },
  ];
  const earlier = earlierSteps(isWorker ? steps.filter(({ action }) => jobEvents.includes(action)) : steps, feed);
  const plannedFor = order?.schedule && !Number.isNaN(Date.parse(order.schedule)) ? new Date(order.schedule) : null;
  const reported: FeedItem = { kind: "event", id: found.id, at: found.createdAt, author: found.tenant.name, action: "REPORTED", reason: null };

  return {
    ...row,
    description: found.description,
    ownerName: found.unit.owner.name,
    building: found.unit.building,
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
          ratings: { tenant: order.tenantFeedback, owner: order.ownerFeedback },
        }
      : null,
    can: {
      findWorker: isOwner && (status === "SUBMITTED" || (status === "PROCUREMENT" && !round)),
      reject: isOwner && status === "SUBMITTED",
      cancel: isOwner
        ? (["SUBMITTED", "PROCUREMENT", "ASSIGNED", "IN_PROGRESS"] as string[]).includes(status)
        : isTenant && (["SUBMITTED", "PROCUREMENT"] as string[]).includes(status),
      start: isWorker && status === "ASSIGNED",
      finish: isWorker && status === "IN_PROGRESS",
      confirm: isTenant && status === "AWAITING_TENANT_CONFIRMATION",
      close: isOwner && (status === "TENANT_CONFIRMED" || canCloseWithoutAnswer(flowOf(found, now), now)),
      rate: Boolean(
        order && ((isTenant && !order.tenantFeedback && (["TENANT_CONFIRMED", "CLOSED"] as string[]).includes(status)) || (isOwner && !order.ownerFeedback && status === "CLOSED")),
      ),
      comment: viewer.role !== "SUPER_ADMIN",
      choosePrivacy: (isOwner || isTenant) && Boolean(order),
    },
  };
}

export type RequestDetails = NonNullable<Awaited<ReturnType<typeof requestDetails>>>;
