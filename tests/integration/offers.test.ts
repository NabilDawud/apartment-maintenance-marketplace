import { describe, expect, test } from "vitest";
import { dateInput } from "@/domain/dates";
import { db } from "@/server/db";
import { openRequests, requestDetails } from "@/server/queries/requests";
import { tenderDetails, tendersFor } from "@/server/queries/tenders";
import { listWorkers, workerPage } from "@/server/queries/workers";
import { declineTender, sendOfferMessage, submitOffer, withdrawOffer } from "@/server/services/offers";
import { cancelRequest } from "@/server/services/requests";
import { awardOffer, changeTender, closeTender, openTender } from "@/server/services/tenders";
import { days, jobOf, offer, person, refused, repair, statusOf, told, trade, worker } from "./world";

describe("asking for offers", () => {
  test("only approved workers in the right trade can be invited", async () => {
    const { owner, request, category } = await repair();
    const unapproved = await worker(category.id, "New", false);
    const ask = (workerIds: string[]) => openTender(owner, { requestId: request.id, mode: "INVITED", workerIds, title: "Leak", brief: "Leak", deadline: null });
    await refused(ask([unapproved.id]), "WORKER_NOT_AVAILABLE", "workerIds");
    await refused(openTender(owner, { requestId: request.id, mode: "PUBLIC", workerIds: [], title: "Leak", brief: "Leak", deadline: days(-1) }), "DATE_IN_PAST", "deadline");
    await refused(openTender(owner, { requestId: request.id, mode: "PUBLIC", workerIds: [], title: "Leak", brief: "Leak", deadline: days(400) }), "DATE_TOO_FAR", "deadline");
    expect(await statusOf(request.id)).toBe("SUBMITTED");
  });

  test("two rounds cannot be open at once", async () => {
    const { owner, request, plumber } = await repair("offers");
    await refused(openTender(owner, { requestId: request.id, mode: "INVITED", workerIds: [plumber.id], title: "Leak", brief: "Leak", deadline: null }), "TENDER_OPEN");
    expect(await db.procurement.count({ where: { requestId: request.id } })).toBe(1);
  });

  test("with no offers, the owner can invite more workers, open it to everyone, or stop and ask again", async () => {
    const { owner, request, category, tenderId } = await repair("offers");
    const [second, third] = [await worker(category.id, "Second"), await worker(category.id, "Third")];
    expect((await tendersFor(second)).fresh).toHaveLength(0);
    await changeTender(owner, tenderId, { workerIds: [second.id], openToAll: false, deadline: days(5) });
    expect((await tendersFor(second)).fresh.map((row) => row.id)).toEqual([tenderId]);
    expect(await told(second)).toContain("tenderInvitationReceived");
    await changeTender(owner, tenderId, { workerIds: [], openToAll: true, deadline: null });
    expect((await tendersFor(third)).fresh).toHaveLength(1);
    await closeTender(owner, tenderId);
    await refused(closeTender(owner, tenderId), "TENDER_CLOSED");
    expect((await tendersFor(third)).fresh).toHaveLength(0);
    await openTender(owner, { requestId: request.id, mode: "PUBLIC", workerIds: [], title: "Leak", brief: "Leak", deadline: null });
    expect(await db.procurement.count({ where: { requestId: request.id, state: "OPEN" } })).toBe(1);
  });

  test("cancelling the request closes the round and tells everyone waiting", async () => {
    const { tenant, owner, plumber, request, tenderId } = await repair("offered");
    await cancelRequest(tenant, request.id, null);
    expect(await db.procurement.findUnique({ where: { id: tenderId } })).toMatchObject({ state: "CANCELLED" });
    await refused(submitOffer(plumber, tenderId, offer({ totalAgorot: 1 })), "TENDER_CLOSED");
    expect(await told(plumber)).toContain("tenderClosed");
    expect(await told(owner)).toContain("requestCancelled");
  });
});

describe("sending an offer", () => {
  test("is refused with a day more than a year ahead", async () => {
    const { owner, plumber, tenderId } = await repair("offers");
    await refused(submitOffer(plumber, tenderId, offer({ validUntil: days(400) })), "DATE_TOO_FAR", "validUntil");
    await refused(submitOffer(plumber, tenderId, offer({ proposedDate: days(400) })), "DATE_TOO_FAR", "proposedDate");
    await refused(changeTender(owner, tenderId, { workerIds: [], openToAll: false, deadline: days(400) }), "DATE_TOO_FAR", "deadline");
    await submitOffer(plumber, tenderId, offer({ validUntil: days(360), proposedDate: days(360) }));
  });

  test("is refused after the deadline, with past dates, and by workers who are not approved or not invited", async () => {
    const { plumber, category, tenderId } = await repair("offers");
    await refused(submitOffer(plumber, tenderId, offer({ validUntil: days(-1) })), "DATE_IN_PAST", "validUntil");
    await refused(submitOffer(plumber, tenderId, offer({ proposedDate: days(-1) })), "DATE_IN_PAST", "proposedDate");
    await refused(submitOffer(await worker(category.id, "Uninvited"), tenderId, offer()), "NOT_FOUND");
    await db.procurement.update({ where: { id: tenderId }, data: { deadline: days(-3) } });
    await refused(submitOffer(plumber, tenderId, offer()), "DEADLINE_PASSED");
    await db.procurement.update({ where: { id: tenderId }, data: { deadline: null } });
    await db.workerProfile.update({ where: { id: plumber.id }, data: { status: "PENDING_REVIEW" } });
    await refused(submitOffer(plumber, tenderId, offer()), "PROFILE_NOT_APPROVED");
    expect(await db.offer.count({ where: { procurementId: tenderId } })).toBe(0);
  });

  test("the owner hears about every worker, every change and every message", async () => {
    const { owner, plumber, category, tenderId, offerId } = await repair("offered");
    const second = await worker(category.id, "Second");
    await changeTender(owner, tenderId, { workerIds: [second.id], openToAll: false, deadline: null });
    await submitOffer(second, tenderId, offer({ totalAgorot: 9_000 }));
    await submitOffer(plumber, tenderId, offer({ totalAgorot: 12_000 }));
    await submitOffer(plumber, tenderId, offer({ totalAgorot: 12_000, ...pick(await db.offer.findUniqueOrThrow({ where: { id: offerId } })) }));
    await sendOfferMessage(plumber, offerId, "I can come earlier");
    await sendOfferMessage(plumber, offerId, "Tomorrow at 9");
    expect((await told(owner)).filter((key) => /^(workerOffer|offerMessage)/.test(key))).toEqual([
      "workerOfferSubmitted",
      "workerOfferSubmitted",
      "workerOfferUpdated",
      "offerMessageReceived",
      "offerMessageReceived",
    ]);
    await sendOfferMessage(owner, offerId, "Good");
    await sendOfferMessage(owner, offerId, "See you then");
    expect((await told(plumber)).filter((key) => key === "offerMessageReceived")).toHaveLength(2);
    await refused(sendOfferMessage(second, offerId, "Hello"), "NOT_FOUND");
    expect((await db.offer.findUniqueOrThrow({ where: { id: offerId } })).updatedFields).toContain("totalAgorot");
  });

  test("a worker can decline without a price, and change their mind", async () => {
    const { plumber, tenderId } = await repair("offers");
    await declineTender(plumber, tenderId);
    expect(await tendersFor(plumber)).toMatchObject({ fresh: [], declined: [{ id: tenderId }] });
    await submitOffer(plumber, tenderId, offer());
    expect(await tendersFor(plumber)).toMatchObject({ declined: [], sent: [{ id: tenderId }] });
    await refused(declineTender(plumber, tenderId), "OFFER_SENT");
  });

  test("a withdrawn offer cannot be chosen, and can be sent again", async () => {
    const { owner, plumber, tenderId, offerId } = await repair("offered");
    await withdrawOffer(plumber, tenderId);
    await refused(awardOffer(owner, offerId, 2), "OFFER_WITHDRAWN");
    expect((await tenderDetails(plumber, tenderId))?.offer).toBeNull();
    expect(await told(owner)).toContain("workerOfferWithdrawn");
    await submitOffer(plumber, tenderId, offer());
    await awardOffer(owner, offerId, 3);
  });
});

function pick({ proposedDate, validUntil }: { proposedDate: Date | null; validUntil: Date }) {
  return { proposedDate, validUntil };
}

describe("a worker whose account was switched off", () => {
  test("is not listed, invited or chosen", async () => {
    const { owner, request, plumber, offerId, tenderId, category } = await repair("offered");
    await db.user.update({ where: { id: plumber.id }, data: { isActive: false } });
    expect((await listWorkers(owner, { categoryId: category.id })).rows).toHaveLength(0);
    expect(await workerPage(owner, plumber.id)).toBeNull();
    expect((await requestDetails(owner, request.id))?.round?.offers[0].isAvailable).toBe(false);
    await refused(awardOffer(owner, offerId, 1), "WORKER_NOT_AVAILABLE");
    await closeTender(owner, tenderId);
    const invite = { requestId: request.id, title: "Leak", brief: "Leak", deadline: null };
    await refused(openTender(owner, { ...invite, mode: "INVITED", workerIds: [plumber.id] }), "WORKER_NOT_AVAILABLE", "workerIds");
    await openTender(owner, { ...invite, mode: "PUBLIC", workerIds: [] });
    expect((await told(plumber)).filter((key) => key === "tenderInvitationReceived")).toHaveLength(1);
  });
});

describe("when nothing can be chosen", () => {
  test("an expired offer waits for the worker to update it, and the owner knows", async () => {
    const { owner, tenant, plumber, tenderId, offerId } = await repair("offered");
    expect(await openRequests(owner)).toMatchObject([{ step: "chooseOffer", offers: 1 }]);
    expect(await tendersFor(plumber)).toMatchObject({ fresh: [], sent: [{ id: tenderId, isExpired: false }] });
    await db.offer.update({ where: { id: offerId }, data: { validUntil: days(-1) } });

    expect(await openRequests(owner)).toMatchObject([{ step: "lapsedOffers", mine: true, offers: 0, lapsedOffers: 1, lowestOffer: null }]);
    expect(await openRequests(tenant)).toMatchObject([{ mine: false }]);
    expect(await tendersFor(plumber)).toMatchObject({ fresh: [{ id: tenderId, isExpired: true }], sent: [] });
    expect(await tenderDetails(plumber, tenderId)).toMatchObject({ isExpired: true, canOffer: true });

    await submitOffer(plumber, tenderId, offer());
    expect(await openRequests(owner)).toMatchObject([{ step: "chooseOffer", offers: 1, lapsedOffers: 0 }]);
    expect(await tendersFor(plumber)).toMatchObject({ fresh: [], sent: [{ id: tenderId, isExpired: false }] });
  });

  test("after the last day for offers, an expired offer does not wait for the worker", async () => {
    const { owner, plumber, tenderId, offerId } = await repair("offered");
    await db.offer.update({ where: { id: offerId }, data: { validUntil: days(-1) } });
    await db.procurement.update({ where: { id: tenderId }, data: { deadline: days(-1) } });
    expect(await tendersFor(plumber)).toMatchObject({ fresh: [], sent: [{ id: tenderId, isExpired: true }] });
    expect(await openRequests(owner)).toMatchObject([{ step: "noOffers", mine: true }]);
  });

  test("an offer of a worker who can't take jobs does not count", async () => {
    const { owner, plumber, tenderId, offerId } = await repair("offered");
    await db.workerProfile.update({ where: { id: plumber.id }, data: { status: "PENDING_REVIEW" } });
    expect(await openRequests(owner)).toMatchObject([{ step: "lapsedOffers", mine: true, offers: 0, lapsedOffers: 1 }]);
    // Until the profile is approved again, the worker can't update an offer either.
    await db.offer.update({ where: { id: offerId }, data: { validUntil: days(-1) } });
    expect(await tendersFor(plumber)).toMatchObject({ fresh: [], sent: [{ id: tenderId }] });
  });

  test("the owner hears when nobody can send an offer", async () => {
    const { owner, plumber, category, tenderId } = await repair("offers");
    const step = async () => (await openRequests(owner))[0].step;
    expect(await step()).toBe("sendOffers");
    await declineTender(plumber, tenderId);
    expect(await step()).toBe("inviteOthers");
    await changeTender(owner, tenderId, { workerIds: [], openToAll: true, deadline: null });
    expect(await step()).toBe("noWorkers");
    const second = await worker(category.id, "Approved later");
    expect(await step()).toBe("sendOffers");
    await db.user.update({ where: { id: second.id }, data: { isActive: false } });
    expect(await step()).toBe("noWorkers");
  });

  test("a new worker in the trade can answer, also when somebody who was asked has changed trades", async () => {
    const { owner, plumber, category, tenderId } = await repair("offers");
    await declineTender(plumber, tenderId);
    await db.workerCategory.updateMany({ where: { workerId: plumber.id }, data: { categoryId: (await trade()).id } });
    await changeTender(owner, tenderId, { workerIds: [], openToAll: true, deadline: null });
    expect(await openRequests(owner)).toMatchObject([{ step: "noWorkers" }]);
    await worker(category.id, "Approved later");
    expect(await openRequests(owner)).toMatchObject([{ step: "sendOffers" }]);
  });
});

describe("choosing an offer", () => {
  test("a price that changed after the owner opened the page is refused", async () => {
    const { owner, plumber, request, tenderId, offerId } = await repair("offered");
    await submitOffer(plumber, tenderId, offer({ totalAgorot: 900_000 }));
    await refused(awardOffer(owner, offerId, 1), "OFFER_CHANGED");
    expect(await db.workOrder.count({ where: { requestId: request.id } })).toBe(0);
    expect(await statusOf(request.id)).toBe("PROCUREMENT");
    await awardOffer(owner, offerId, 2);
    expect(await jobOf(request.id)).toMatchObject({ amountAgorot: 900_000, workerId: plumber.id });
  });

  test("an expired offer and a suspended worker are refused", async () => {
    const { owner, plumber, offerId } = await repair("offered");
    await db.offer.update({ where: { id: offerId }, data: { validUntil: days(-1) } });
    await refused(awardOffer(owner, offerId, 1), "OFFER_EXPIRED");
    await db.offer.update({ where: { id: offerId }, data: { validUntil: days(1) } });
    await db.workerProfile.update({ where: { id: plumber.id }, data: { status: "SUSPENDED" } });
    await refused(awardOffer(owner, offerId, 1), "WORKER_NOT_AVAILABLE");
  });

  test("today is still a visit day, also when an older version saved the first moment of the day", async () => {
    const { owner, request, offerId } = await repair("offered");
    const today = new Date(`${dateInput(new Date())}T00:00:00Z`);
    await db.offer.update({ where: { id: offerId }, data: { proposedDate: today } });
    expect((await requestDetails(owner, request.id))?.round?.offers[0].isDayPassed).toBe(false);
    await awardOffer(owner, offerId, 1);
    expect((await requestDetails(owner, request.id))?.work).toMatchObject({ date: today, isDayPassed: false });
  });

  test("a visit day that has passed is marked, and does not become the plan of the job", async () => {
    const { owner, plumber, request, tenderId, offerId } = await repair("offered");
    const dayPassed = async () => (await requestDetails(owner, request.id))?.round?.offers[0].isDayPassed;
    expect(await dayPassed()).toBe(false);
    await db.offer.update({ where: { id: offerId }, data: { proposedDate: days(-1) } });
    expect(await dayPassed()).toBe(true);
    await submitOffer(plumber, tenderId, offer({ proposedDate: days(4) }));
    expect(await dayPassed()).toBe(false);
    await db.offer.update({ where: { id: offerId }, data: { proposedDate: days(-1) } });
    await awardOffer(owner, offerId, 2);
    expect((await requestDetails(plumber, request.id))?.work).toMatchObject({ date: null, isDayPassed: false });
  });

  test("two choices at the same time make one job", async () => {
    const { owner, category, request, tenderId, offerId } = await repair("offered");
    const second = await worker(category.id, "Second");
    await changeTender(owner, tenderId, { workerIds: [second.id], openToAll: false, deadline: null });
    await submitOffer(second, tenderId, offer({ totalAgorot: 9_000 }));
    const other = await db.offer.findFirstOrThrow({ where: { procurementId: tenderId, workerId: second.id } });
    const results = await Promise.allSettled([awardOffer(owner, offerId, 1), awardOffer(owner, other.id, 1)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await db.workOrder.count({ where: { requestId: request.id } })).toBe(1);
    expect(await db.offer.count({ where: { procurementId: tenderId, state: "ACCEPTED" } })).toBe(1);
  });

  test("everyone hears the result, and only the chosen worker gets the way to the job", async () => {
    const { owner, tenant, plumber, category, tenderId, offerId, request } = await repair("offered");
    const second = await worker(category.id, "Second");
    await changeTender(owner, tenderId, { workerIds: [second.id], openToAll: false, deadline: null });
    await submitOffer(second, tenderId, offer({ totalAgorot: 20_000 }));
    await refused(awardOffer(await person("OWNER"), offerId, 1), "NOT_FOUND");
    await awardOffer(owner, offerId, 1);
    expect(await told(plumber)).toContain("workOrderAwarded");
    expect(await told(tenant)).toContain("workerAssigned");
    expect(await told(second)).toContain("offerNotSelected");
    expect(await tenderDetails(plumber, tenderId)).toMatchObject({ result: "chosen", jobId: request.id });
    expect(await tenderDetails(second, tenderId)).toMatchObject({ result: "notChosen", jobId: null });
  });
});
