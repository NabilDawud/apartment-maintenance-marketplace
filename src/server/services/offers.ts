import { DomainError } from "@/domain/errors";
import { assertRole, managedUnits, managersOf, openTendersFor, type Tx, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { notify } from "@/server/events";

export type OfferInput = {
  totalAgorot: number;
  scope: string;
  assumptions: string | null;
  duration: string | null;
  proposedDate: Date | null;
  validUntil: Date;
};

const forWorker = {
  request: {
    select: {
      id: true,
      title: true,
      unit: { select: { ownerId: true, building: { select: { ownerId: true, canManageUnitRequests: true } } } },
    },
  },
} as const;

/** An open tender this worker may answer. The row stays locked, so it cannot be awarded or closed meanwhile. */
async function answerableTender(tx: Tx, viewer: Viewer, tenderId: string) {
  assertRole(viewer, "WORKER");
  await tx.$queryRaw`SELECT 1 FROM "Procurement" WHERE "id" = ${tenderId} FOR SHARE`;
  const tender = await tx.procurement.findFirst({ where: { AND: [{ id: tenderId }, openTendersFor(viewer.id)] }, include: forWorker });
  if (tender) return { ...tender, managers: managersOf(tender.request.unit) };
  const known = await tx.procurement.count({
    where: { id: tenderId, OR: [{ invitations: { some: { workerId: viewer.id } } }, { offers: { some: { workerId: viewer.id } } }] },
  });
  throw new DomainError(known ? "TENDER_CLOSED" : "NOT_FOUND");
}

/** Sends an offer, or changes the one this worker already sent. */
export async function submitOffer(viewer: Viewer, tenderId: string, input: OfferInput) {
  const now = new Date();
  if (input.validUntil <= now) throw new DomainError("DATE_IN_PAST", "validUntil");
  if (input.proposedDate && input.proposedDate <= now) throw new DomainError("DATE_IN_PAST", "proposedDate");
  await db.$transaction(async (tx) => {
    const tender = await answerableTender(tx, viewer, tenderId);
    if (tender.deadline && tender.deadline <= now) throw new DomainError("DEADLINE_PASSED");
    const profile = await tx.workerProfile.findUnique({ where: { id: viewer.id }, select: { status: true } });
    if (profile?.status !== "APPROVED") throw new DomainError("PROFILE_NOT_APPROVED");

    const terms = {
      totalAgorot: input.totalAgorot,
      scopeInclusions: input.scope,
      assumptions: input.assumptions,
      duration: input.duration,
      proposedDate: input.proposedDate,
      validUntil: input.validUntil,
    };
    const key = { procurementId_workerId: { procurementId: tenderId, workerId: viewer.id } };
    const existing = await tx.offer.findUnique({ where: key });
    // After withdrawing, a new offer starts fresh: there is nothing to compare it with.
    const isUpdate = existing?.state === "SUBMITTED";
    const updatedFields = isUpdate
      ? (Object.keys(terms) as (keyof typeof terms)[]).filter((field) => String(existing[field] ?? "") !== String(terms[field] ?? ""))
      : [];
    if (isUpdate && !updatedFields.length) return;
    const offer = await tx.offer.upsert({
      where: key,
      create: { procurementId: tenderId, workerId: viewer.id, ...terms },
      update: { ...terms, updatedFields, state: "SUBMITTED", version: { increment: 1 } },
    });
    await tx.tenderInvitation.updateMany({ where: { procurementId: tenderId, workerId: viewer.id }, data: { response: "OFFERED" } });
    await notify(tx, tender.managers, isUpdate ? "workerOfferUpdated" : "workerOfferSubmitted", `${offer.id}:${offer.version}`, {
      requestId: tender.request.id,
      requestTitle: tender.request.title,
      actorName: viewer.name,
    });
  });
}

export async function withdrawOffer(viewer: Viewer, tenderId: string) {
  await db.$transaction(async (tx) => {
    const tender = await answerableTender(tx, viewer, tenderId);
    const mine = { procurementId: tenderId, workerId: viewer.id };
    const { count } = await tx.offer.updateMany({ where: { ...mine, state: "SUBMITTED" }, data: { state: "WITHDRAWN", version: { increment: 1 } } });
    if (!count) throw new DomainError("NOT_FOUND");
    await tx.tenderInvitation.updateMany({ where: mine, data: { response: "PENDING" } });
    const offer = await tx.offer.findFirstOrThrow({ where: mine });
    await notify(tx, tender.managers, "workerOfferWithdrawn", `${offer.id}:${offer.version}`, {
      requestId: tender.request.id,
      requestTitle: tender.request.title,
      actorName: viewer.name,
    });
  });
}

/** Takes a tender off this worker's list. It also works for tenders open to everyone. */
export async function declineTender(viewer: Viewer, tenderId: string) {
  await db.$transaction(async (tx) => {
    await answerableTender(tx, viewer, tenderId);
    const mine = { procurementId: tenderId, workerId: viewer.id };
    if (await tx.offer.count({ where: { ...mine, state: "SUBMITTED" } })) throw new DomainError("OFFER_SENT");
    await tx.tenderInvitation.upsert({
      where: { procurementId_workerId: mine },
      create: { ...mine, response: "DECLINED" },
      update: { response: "DECLINED" },
    });
  });
}

/** The conversation about an offer, between the worker and the people who manage the request. */
export async function sendOfferMessage(viewer: Viewer, offerId: string, message: string) {
  assertRole(viewer, "OWNER", "WORKER");
  await db.$transaction(async (tx) => {
    const offer = await tx.offer.findFirst({
      where: { id: offerId, ...(viewer.role === "WORKER" ? { workerId: viewer.id } : { procurement: { request: { unit: managedUnits(viewer.id) } } }) },
      include: { procurement: { include: forWorker } },
    });
    if (!offer) throw new DomainError("NOT_FOUND");
    if (offer.state !== "SUBMITTED" || offer.procurement.state !== "OPEN") throw new DomainError("TENDER_CLOSED");
    const { id: requestId, title: requestTitle, unit } = offer.procurement.request;
    const sent = await tx.offerMessage.create({ data: { offerId, authorId: viewer.id, message } });
    if (viewer.role === "WORKER") {
      await notify(tx, managersOf(unit), "offerMessageReceived", sent.id, { requestId, requestTitle, actorName: viewer.name });
    } else {
      // Workers learn names once they are chosen.
      await notify(tx, offer.workerId, "offerMessageReceived", sent.id, { tenderId: offer.procurementId, requestTitle });
    }
  });
}
