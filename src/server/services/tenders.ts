import type { ProcurementMode } from "@prisma/client";
import { assertUpcoming, isDayPassed } from "@/domain/dates";
import { DomainError } from "@/domain/errors";
import { assertRole, availableWorker, visibleRequests, type Tx, type Viewer } from "@/server/access";
import { db, isUniqueError } from "@/server/db";
import { notify, recordEvent } from "@/server/events";
import { closeOpenTender, moveRequest, requestFor, tellOtherOwner, whyNot } from "./requests";
import { holdWorker } from "./workers";

type Job = { categoryId: string; building: { regionId: string | null } };

/**
 * Approved workers in the trade and the area of this job. With `ids`, exactly these: an owner may also choose
 * somebody from another area, but all of them need the trade.
 */
async function qualifiedWorkers(tx: Tx, { categoryId, building: { regionId } }: Job, ids?: string[]) {
  const workers = await tx.workerProfile.findMany({
    where: {
      ...availableWorker,
      categories: { some: { categoryId } },
      ...(ids ? { id: { in: ids } } : regionId ? { serviceAreas: { some: { areaId: regionId } } } : {}),
    },
    select: { id: true },
  });
  if (ids && workers.length !== new Set(ids).size) throw new DomainError("WORKER_NOT_AVAILABLE", "workerIds");
  return workers.map((worker) => worker.id);
}

/** Asks workers for offers: chosen ones, or every approved worker in the trade who works in the area. */
export async function openTender(
  viewer: Viewer,
  input: { requestId: string; mode: Extract<ProcurementMode, "INVITED" | "PUBLIC">; workerIds: string[]; title: string; brief: string; deadline: Date | null; /** The photos that workers see. */ photoIds?: string[] },
) {
  assertRole(viewer, "OWNER");
  const { deadline } = input;
  assertUpcoming(deadline, "deadline");
  try {
    await db.$transaction(async (tx) => {
      const request = await requestFor(tx, viewer, input.requestId);
      const workerIds = await qualifiedWorkers(tx, request, input.mode === "INVITED" ? input.workerIds : undefined);
      await moveRequest(tx, request.id, ["SUBMITTED", "PROCUREMENT"], "PROCUREMENT");
      const [category, last] = await Promise.all([
        tx.serviceCategory.findUniqueOrThrow({ where: { id: request.categoryId }, select: { code: true } }),
        tx.procurement.aggregate({ where: { requestId: request.id }, _max: { roundNumber: true } }),
      ]);
      const tender = await tx.procurement.create({
        data: {
          requestId: request.id,
          roundNumber: (last._max.roundNumber ?? 0) + 1,
          mode: input.mode,
          state: "OPEN",
          title: input.title,
          sanitizedBrief: input.brief,
          categorySnapshot: category.code,
          areaSnapshot: request.building.area,
          deadline,
          openedAt: new Date(),
          invitations: { create: workerIds.map((workerId) => ({ workerId })) },
        },
      });
      // All others stay hidden, also one that came while the owner was writing.
      const chosen = input.photoIds ?? [];
      await tx.photo.updateMany({ where: { requestId: request.id, id: { in: chosen } }, data: { forWorkers: true } });
      await tx.photo.updateMany({ where: { requestId: request.id, id: { notIn: chosen } }, data: { forWorkers: false } });
      const event = await recordEvent(tx, viewer.id, request.id, "TENDER_OPENED");
      await notify(tx, workerIds, "tenderInvitationReceived", tender.id, { tenderId: tender.id, requestTitle: input.title });
      await tellOtherOwner(tx, viewer, request, "ASKED", event.id);
    });
  } catch (error) {
    if (isUniqueError(error)) throw new DomainError("TENDER_OPEN");
    throw error;
  }
}

/** An open round of offers, with its request locked. */
async function managedTender(tx: Tx, viewer: Viewer, tenderId: string) {
  assertRole(viewer, "OWNER");
  const found = await tx.procurement.findUnique({ where: { id: tenderId }, select: { requestId: true } });
  if (!found) throw new DomainError("NOT_FOUND");
  const request = await requestFor(tx, viewer, found.requestId);
  const tender = await tx.procurement.findUniqueOrThrow({ where: { id: tenderId }, include: { invitations: { select: { workerId: true } } } });
  if (tender.state !== "OPEN") throw new DomainError(whyNot(request.status, "TENDER_CLOSED"));
  return { ...tender, request, titleForWorkers: tender.title ?? request.title };
}

/** Workers who are waiting in an open round: asked and not declined, or with an offer. Not those who had the job already. */
async function waitingWorkers(tx: Tx, procurementId: string) {
  const workers = await tx.workerProfile.findMany({
    where: {
      ...availableWorker,
      offers: { none: { procurementId, state: "DECLINED" } },
      OR: [{ invitations: { some: { procurementId, response: { not: "DECLINED" } } } }, { offers: { some: { procurementId, state: "SUBMITTED" } } }],
    },
    select: { id: true },
  });
  return workers.map((worker) => worker.id);
}

/** Widens an open round: more workers, everyone in the trade and the area, or a new deadline. Returns whether anything is different now. */
export async function changeTender(viewer: Viewer, tenderId: string, input: { workerIds: string[]; openToAll: boolean; deadline: Date | null }) {
  const { deadline } = input;
  assertUpcoming(deadline, "deadline");
  return db.$transaction(async (tx) => {
    const tender = await managedTender(tx, viewer, tenderId);
    const invited = new Set(tender.invitations.map((invitation) => invitation.workerId));
    const wanted = input.openToAll
      ? await qualifiedWorkers(tx, tender.request)
      : input.workerIds.length
        ? await qualifiedWorkers(tx, tender.request, input.workerIds)
        : [];
    const added = wanted.filter((id) => !invited.has(id));
    const opens = input.openToAll && tender.mode !== "PUBLIC";
    const isMoved = deadline?.getTime() !== tender.deadline?.getTime();
    if (!added.length && !opens && !isMoved) return false;
    // Those who are asked now read the new day in their invitation.
    const waiting = isMoved ? await waitingWorkers(tx, tenderId) : [];
    if (opens || isMoved) await tx.procurement.update({ where: { id: tenderId }, data: { deadline, ...(opens ? { mode: "PUBLIC" } : {}) } });
    await tx.tenderInvitation.createMany({ data: added.map((workerId) => ({ procurementId: tenderId, workerId })), skipDuplicates: true });
    const event = await recordEvent(tx, viewer.id, tender.request.id, "TENDER_CHANGED");
    const about = { tenderId, requestTitle: tender.titleForWorkers };
    await notify(tx, added, "tenderInvitationReceived", tenderId, about);
    await notify(tx, waiting, "tenderDeadlineChanged", event.id, { ...about, ...(deadline ? { decision: "SET", day: deadline.toISOString() } : { decision: "NONE" }) });
    return true;
  });
}

/** Stops taking offers without choosing one. The owner can ask again or cancel the request. */
export async function closeTender(viewer: Viewer, tenderId: string) {
  await db.$transaction(async (tx) => {
    const tender = await managedTender(tx, viewer, tenderId);
    const closed = await closeOpenTender(tx, tender.request.id, "CLOSED_NO_AWARD");
    if (!closed) throw new DomainError("TENDER_CLOSED");
    // The search starts again now. Lists show since when a request has been waiting.
    await moveRequest(tx, tender.request.id, ["PROCUREMENT"], "PROCUREMENT");
    const event = await recordEvent(tx, viewer.id, tender.request.id, "TENDER_CLOSED");
    await notify(tx, closed.workerIds, "tenderClosed", tenderId, { tenderId, requestTitle: tender.titleForWorkers });
    await tellOtherOwner(tx, viewer, tender.request, "STOPPED", event.id);
  });
}

/** Chooses an offer. `version` is the one the owner was looking at: a changed offer has to be read again. */
export async function awardOffer(viewer: Viewer, offerId: string, version: number) {
  assertRole(viewer, "OWNER");
  await db.$transaction(async (tx) => {
    const now = new Date();
    const offer = await tx.offer.findFirst({
      where: { id: offerId, procurement: { request: visibleRequests(viewer) } },
      include: { procurement: { select: { requestId: true, title: true } } },
    });
    if (!offer) throw new DomainError("NOT_FOUND");
    const request = await requestFor(tx, viewer, offer.procurement.requestId);
    if (request.status !== "PROCUREMENT") throw new DomainError(whyNot(request.status, "TENDER_CLOSED"));
    await holdWorker(tx, offer.workerId);
    if (!(await tx.workerProfile.count({ where: { ...availableWorker, id: offer.workerId } }))) throw new DomainError("WORKER_NOT_AVAILABLE");

    const tender = await tx.procurement.updateMany({
      where: { id: offer.procurementId, state: "OPEN" },
      data: { state: "AWARDED", awardedAt: now, closedAt: now },
    });
    if (!tender.count) throw new DomainError("TENDER_CLOSED");
    const accepted = await tx.offer.updateMany({
      where: { id: offerId, version, state: "SUBMITTED", validUntil: { gt: now } },
      data: { state: "ACCEPTED" },
    });
    if (!accepted.count) {
      const current = await tx.offer.findUniqueOrThrow({ where: { id: offerId } });
      throw new DomainError(current.state !== "SUBMITTED" ? "OFFER_WITHDRAWN" : current.version !== version ? "OFFER_CHANGED" : "OFFER_EXPIRED");
    }
    const others = await tx.offer.findMany({ where: { procurementId: offer.procurementId, state: "SUBMITTED" }, select: { workerId: true } });
    await tx.offer.updateMany({ where: { procurementId: offer.procurementId, state: "SUBMITTED" }, data: { state: "NOT_SELECTED" } });

    await moveRequest(tx, request.id, ["PROCUREMENT"], "ASSIGNED");
    const { building, unit } = request;
    const order = await tx.workOrder.create({
      data: {
        requestId: request.id,
        acceptedOfferId: offer.id,
        workerId: offer.workerId,
        amountAgorot: offer.totalAgorot,
        currency: offer.currency,
        scope: offer.scopeInclusions,
        // A day that has already passed is not a plan. The owner saw that before choosing.
        schedule: offer.proposedDate && !isDayPassed(offer.proposedDate, now) ? offer.proposedDate.toISOString() : null,
        duration: offer.duration,
        offerVersion: offer.version,
        // Before the first event and comment of this job: the worker reads what comes after it.
        assignedAt: now,
        locationSnapshot: [building.name, unit?.label, building.address, building.area].filter(Boolean).join("، "),
      },
    });
    const params = { requestId: request.id, requestTitle: request.title };
    const event = await recordEvent(tx, viewer.id, request.id, "WORKER_CHOSEN");
    await notify(tx, offer.workerId, "workOrderAwarded", order.id, params);
    await notify(tx, request.tenants, "workerAssigned", order.id, params);
    await notify(tx, others.map((other) => other.workerId), "offerNotSelected", order.id, {
      tenderId: offer.procurementId,
      requestTitle: offer.procurement.title ?? request.title,
    });
    await tellOtherOwner(tx, viewer, request, "CHOSEN", event.id);
  });
}
