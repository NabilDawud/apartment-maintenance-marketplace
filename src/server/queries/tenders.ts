import type { Prisma } from "@prisma/client";
import { assertRole, openTendersFor, tendersKnownTo, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { photosOf } from "./photos";
import { isApproved } from "./workers";

// What a worker sees before they are chosen: the problem and the area.
// Not the building, the unit, the address, or anyone's name.
const publicFields = {
  id: true,
  title: true,
  mode: true,
  state: true,
  areaSnapshot: true,
  deadline: true,
  openedAt: true,
  request: { select: { title: true, urgency: true, status: true, category: { select: { code: true, nameAr: true, nameEn: true } } } },
} satisfies Prisma.ProcurementSelect;

const rowSelect = (workerId: string) =>
  ({
    ...publicFields,
    invitations: { where: { workerId }, select: { response: true } },
    offers: { where: { workerId }, select: { totalAgorot: true, state: true, validUntil: true } },
  }) satisfies Prisma.ProcurementSelect;

type Row = Prisma.ProcurementGetPayload<{ select: ReturnType<typeof rowSelect> }>;

function toRow(row: Row, now: Date) {
  const [offer] = row.offers;
  const { urgency, category } = row.request;
  return {
    id: row.id,
    title: row.title ?? row.request.title,
    urgency,
    category,
    area: row.areaSnapshot,
    deadline: row.deadline,
    openedAt: row.openedAt,
    isLate: row.state !== "OPEN" || (row.deadline !== null && row.deadline <= now),
    response: row.invitations[0]?.response ?? "PENDING",
    offer: offer ?? null,
    /** The owner can't choose the offer any more, until the worker updates it. */
    isExpired: row.state === "OPEN" && offer?.state === "SUBMITTED" && offer.validUntil <= now,
  };
}

export type TenderRow = ReturnType<typeof toRow>;

/** Work this person can offer on, their offers that are still open, and what they declined. */
export async function tendersFor(viewer: Viewer) {
  assertRole(viewer, "WORKER");
  const now = new Date();
  const approved = await isApproved(viewer.id);
  const mine = { offers: { some: { workerId: viewer.id, state: "SUBMITTED" as const } } };
  const rows = await db.procurement.findMany({
    where: approved ? { OR: [openTendersFor(viewer.id), { state: "OPEN", ...mine }] } : { state: "OPEN", ...mine },
    select: rowSelect(viewer.id),
    orderBy: [{ openedAt: "desc" }, { id: "asc" }],
  });
  const all = rows.map((row) => toRow(row, now));
  // An expired offer goes back to the work that waits for an offer, as long as this person can update it.
  const isSent = (row: TenderRow) => row.offer?.state === "SUBMITTED" && !(row.isExpired && approved && !row.isLate);
  const sent = all.filter(isSent);
  const rest = all.filter((row) => !isSent(row) && !row.isLate);
  return { fresh: rest.filter((row) => row.response !== "DECLINED"), sent, declined: rest.filter((row) => row.response === "DECLINED") };
}

/** One tender for a worker, also when it is over. The job itself is only for workers who are approved, or who sent an offer. */
export async function tenderDetails(viewer: Viewer, tenderId: string) {
  assertRole(viewer, "WORKER");
  const approved = await isApproved(viewer.id);
  const found = await db.procurement.findFirst({
    where: { id: tenderId, ...tendersKnownTo(viewer.id, approved) },
    select: {
      ...rowSelect(viewer.id),
      requestId: true,
      sanitizedBrief: true,
      offers: {
        where: { workerId: viewer.id },
        select: {
          id: true,
          state: true,
          totalAgorot: true,
          scopeInclusions: true,
          assumptions: true,
          duration: true,
          proposedDate: true,
          validUntil: true,
          messages: { select: { id: true, message: true, createdAt: true, authorId: true }, orderBy: { createdAt: "asc" } },
        },
      },
    },
  });
  if (!found) return null;
  const [offer] = found.offers;
  const ended = offer?.state === "DECLINED" ? await db.workOrder.findUnique({ where: { acceptedOfferId: offer.id }, select: { endedById: true, endReason: true } }) : null;
  const isOpen = found.state === "OPEN" && found.request.status === "PROCUREMENT";
  const photos = isOpen && approved ? await photosOf(viewer, found.requestId, approved) : [];
  const row = toRow(found, new Date());
  const live = offer && offer.state !== "WITHDRAWN" ? offer : null;
  return {
    ...row,
    isApproved: approved,
    brief: approved || live ? (found.sanitizedBrief ?? "") : null,
    /** Those the owner chose for workers, while they can send an offer. */
    photos,
    offer: live ? { ...live, messages: live.messages.map(({ authorId, ...message }) => ({ ...message, mine: authorId === viewer.id })) } : null,
    result: ended ? (ended.endedById === viewer.id ? ("givenBack" as const) : ("takenBack" as const)) : live?.state === "ACCEPTED" ? ("chosen" as const) : isOpen ? ("open" as const) : found.state === "AWARDED" ? ("notChosen" as const) : ("closed" as const),
    /** Why the job ended before the work was finished. */
    endReason: ended?.endReason ?? null,
    // Only the chosen worker gets the way to the job, and with it the address.
    jobId: live?.state === "ACCEPTED" ? found.requestId : null,
    canOffer: isOpen && approved && !row.isLate && !ended,
  };
}

export type TenderDetails = NonNullable<Awaited<ReturnType<typeof tenderDetails>>>;
