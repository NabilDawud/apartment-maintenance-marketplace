import { describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { openRequests, requestDetails } from "@/server/queries/requests";
import { ownProfile, workerPage } from "@/server/queries/workers";
import { endTenancy } from "@/server/services/memberships";
import { openNotification } from "@/server/services/notifications";
import { cancelRequest, closeRequest, rejectRequest } from "@/server/services/requests";
import { awardOffer } from "@/server/services/tenders";
import { confirmWork, finishWork, rateWorker, sendBackWork, startWork } from "@/server/services/work";
import { reviewProfile, submitProfile } from "@/server/services/workers";
import { days, joinUnit, person, refused, repair, statusOf, told, trade, worker } from "./world";

describe("doing the work", () => {
  test("every step is recorded with its time, and the right people hear about it", async () => {
    const { owner, tenant, plumber, request } = await repair("finished");
    await confirmWork(tenant, request.id);
    await closeRequest(owner, request.id);
    const order = await db.workOrder.findFirstOrThrow({ where: { requestId: request.id } });
    for (const time of [order.startedAt, order.completedAt, order.confirmedAt, order.closedAt]) expect(time).toBeInstanceOf(Date);
    expect(await statusOf(request.id)).toBe("CLOSED");
    expect(await told(tenant)).toEqual(["membershipDecided", "workerAssigned", "workStarted", "workCompletionReady", "requestClosed"]);
    expect(await told(plumber)).toEqual(expect.arrayContaining(["workOrderAwarded", "workConfirmed", "requestClosed"]));
    const details = await requestDetails(owner, request.id);
    expect(details?.feed.map((item) => (item.kind === "event" ? item.action : item.text))).toEqual([
      "REPORTED",
      "TENDER_OPENED",
      "WORKER_CHOSEN",
      "WORK_STARTED",
      "WORK_FINISHED",
      "WORK_CONFIRMED",
      "REQUEST_CLOSED",
    ]);
  });

  test("steps cannot be skipped or taken by someone else", async () => {
    const { owner, tenant, plumber, category, request } = await repair("chosen");
    await refused(finishWork(plumber, request.id, null), "REQUEST_CHANGED");
    await refused(startWork(await worker(category.id, "Other"), request.id), "NOT_FOUND");
    await refused(startWork(owner, request.id), "NOT_ALLOWED");
    await refused(confirmWork(tenant, request.id), "REQUEST_CHANGED");
    await refused(closeRequest(owner, request.id), "REQUEST_CHANGED");
    await startWork(plumber, request.id);
    await refused(startWork(plumber, request.id), "REQUEST_CHANGED");
  });

  test("a planned day that has passed is marked until the work starts", async () => {
    const { tenant, plumber, request } = await repair("chosen");
    const work = async () => (await requestDetails(tenant, request.id))?.work;
    expect(await work()).toMatchObject({ date: expect.any(Date), isDayPassed: false });
    await db.workOrder.updateMany({ where: { requestId: request.id }, data: { schedule: days(-1).toISOString() } });
    expect(await work()).toMatchObject({ date: expect.any(Date), isDayPassed: true });
    await startWork(plumber, request.id);
    expect(await work()).toMatchObject({ isDayPassed: false });
  });

  test("unfinished work goes back to the worker with a reason", async () => {
    const { owner, tenant, plumber, request } = await repair("finished");
    await sendBackWork(tenant, request.id, "It still drips");
    expect(await statusOf(request.id)).toBe("IN_PROGRESS");
    expect(await told(plumber)).toContain("workSentBack");
    expect(await told(owner)).toContain("workSentBack");
    expect((await requestDetails(plumber, request.id))?.feed).toContainEqual(expect.objectContaining({ action: "WORK_SENT_BACK", reason: "It still drips" }));
    await finishWork(plumber, request.id, null);
    await confirmWork(tenant, request.id);
  });

  test("the owner can close after three days without an answer, or when the tenant has left", async () => {
    const waiting = await repair("finished");
    await refused(closeRequest(waiting.owner, waiting.request.id), "TOO_EARLY");
    await db.workOrder.updateMany({ where: { requestId: waiting.request.id }, data: { completedAt: days(-3) } });
    expect((await openRequests(waiting.owner))[0]).toMatchObject({ mine: true, step: "closeWithoutAnswer" });
    await closeRequest(waiting.owner, waiting.request.id);
    expect(await statusOf(waiting.request.id)).toBe("CLOSED");

    const left = await repair("finished");
    await endTenancy(left.tenant, left.tenancy.id);
    await closeRequest(left.owner, left.request.id);
    expect(await statusOf(left.request.id)).toBe("CLOSED");
  });
});

describe("work in a unit the tenant has left", () => {
  test("the owner is told when it is finished, because nobody else will close it", async () => {
    const { owner, tenant, plumber, request, tenancy } = await repair("working");
    await endTenancy(owner, tenancy.id);
    await finishWork(plumber, request.id, null);
    expect(await told(owner)).toContain("workCompletionReady");
    // Nobody asks the person who left whether it is fixed.
    expect(await told(tenant)).not.toContain("workCompletionReady");
    await closeRequest(owner, request.id);
    expect(await statusOf(request.id)).toBe("CLOSED");
  });

  test("it is the owner's turn at once, and everybody reads why", async () => {
    const { owner, tenant, plumber, request, tenancy } = await repair("finished");
    await endTenancy(tenant, tenancy.id);
    const { endedAt } = await db.tenancy.findUniqueOrThrow({ where: { id: tenancy.id } });
    const seen = async (viewer: Viewer) => (await requestDetails(viewer, request.id))!;
    expect(await seen(owner)).toMatchObject({ step: "tenantGone", mine: true, movedOutAt: endedAt, since: endedAt, can: { close: true } });
    for (const viewer of [tenant, plumber, await person("SUPER_ADMIN")]) expect(await seen(viewer)).toMatchObject({ step: "tenantGone", mine: false, who: "manager", movedOutAt: endedAt });
    // Whoever knows that it is fixed, or not, can still say so.
    expect((await seen(tenant)).can.confirm).toBe(true);
    await sendBackWork(tenant, request.id, "It dripped again on my last day");
    expect(await seen(plumber)).toMatchObject({ step: "finishWork", mine: true });
  });

  test.each(["reported", "offers", "chosen", "working"] as const)("%s: the request says since when the tenant is gone, and its history who said so", async (stage) => {
    const { owner, tenant, request, tenancy } = await repair(stage);
    expect(await requestDetails(owner, request.id)).toMatchObject({ movedOutAt: null });
    const before = await requestDetails(owner, request.id);
    await endTenancy(owner, tenancy.id);
    const after = await requestDetails(owner, request.id);
    expect(after).toMatchObject({ step: before!.step, since: before!.since });
    expect(after!.movedOutAt).toBeInstanceOf(Date);
    expect((await requestDetails(tenant, request.id))!.feed.at(-1)).toMatchObject({ action: "TENANT_MOVED_OUT", author: owner.name });
  });

  test("requests that were finished before stay as they were", async () => {
    const { owner, tenant, plumber, request, tenancy } = await repair("finished");
    await confirmWork(tenant, request.id);
    await closeRequest(owner, request.id);
    await endTenancy(tenant, tenancy.id);
    for (const viewer of [owner, plumber]) {
      const page = (await requestDetails(viewer, request.id))!;
      expect(page.movedOutAt).toBeNull();
      expect(page.feed).not.toContainEqual(expect.objectContaining({ action: "TENANT_MOVED_OUT" }));
    }
  });

  test("a tenant who left before this was recorded is in the history too", async () => {
    const { owner, request, tenancy } = await repair("working");
    await db.tenancy.update({ where: { id: tenancy.id }, data: { endedAt: days(-1) } });
    await db.auditEvent.deleteMany({ where: { resourceId: request.id } });
    const lines = (await requestDetails(owner, request.id))!.feed.filter((item) => item.kind === "event" && item.action === "TENANT_MOVED_OUT");
    expect(lines).toMatchObject([{ author: null }]);
  });

  test("a worker who is chosen later reads that the tenant is gone, but no steps from before", async () => {
    const { owner, plumber, request, tenancy, offerId } = await repair("offered");
    await endTenancy(owner, tenancy.id);
    await awardOffer(owner, offerId, 1);
    const page = (await requestDetails(plumber, request.id))!;
    expect(page.movedOutAt).toBeInstanceOf(Date);
    expect(page.feed.map((item) => item.kind === "event" && item.action)).toEqual(["REPORTED", "WORKER_CHOSEN"]);
  });

  test("a tenant who comes back finds their open requests as before", async () => {
    const { owner, tenant, unit, request, tenancy } = await repair("finished");
    const { updatedAt } = await db.maintenanceRequest.findUniqueOrThrow({ where: { id: request.id } });
    await endTenancy(owner, tenancy.id);
    await joinUnit(owner, tenant, unit);
    expect(await requestDetails(tenant, request.id)).toMatchObject({ step: "confirmWork", mine: true, movedOutAt: null, updatedAt });
    await refused(closeRequest(owner, request.id), "TOO_EARLY");
  });
});

describe("rating", () => {
  test("is separate from confirming, and counts once per person", async () => {
    const { owner, tenant, plumber, request } = await repair("finished");
    await refused(rateWorker(tenant, request.id, 1, "Still leaks"), "TOO_EARLY");
    expect(await statusOf(request.id)).toBe("AWAITING_TENANT_CONFIRMATION");
    await confirmWork(tenant, request.id);
    await rateWorker(tenant, request.id, 5, "Clean work");
    await refused(rateWorker(tenant, request.id, 1, null), "ALREADY_RATED");
    await refused(rateWorker(owner, request.id, 4, null), "TOO_EARLY");
    await closeRequest(owner, request.id);
    await rateWorker(owner, request.id, 4, null);
    expect(await workerPage(owner, plumber.id)).toMatchObject({ rating: 4.5, ratings: 2, completed: 1 });
  });
});

describe("cancelling and rejecting", () => {
  test("the tenant can cancel until a worker is chosen, the owner until the work is finished", async () => {
    const chosen = await repair("chosen");
    await refused(cancelRequest(chosen.tenant, chosen.request.id, null), "ALREADY_CHOSEN");
    await refused(cancelRequest(chosen.owner, chosen.request.id, null), "REASON_REQUIRED", "reason");
    await cancelRequest(chosen.owner, chosen.request.id, "The tenant repaired it");
    expect(await told(chosen.plumber)).toContain("requestCancelled");
    expect(await told(chosen.tenant)).toContain("requestCancelled");
    const finished = await repair("finished");
    await refused(cancelRequest(finished.owner, finished.request.id, "No"), "REQUEST_CHANGED");
  });

  test("only a new request can be rejected, and the tenant reads why", async () => {
    const fresh = await repair();
    await rejectRequest(fresh.owner, fresh.request.id, "Already reported");
    expect((await requestDetails(fresh.tenant, fresh.request.id))?.feed).toMatchObject([{ action: "REPORTED" }, { action: "REQUEST_REJECTED", reason: "Already reported" }]);
    const offered = await repair("offers");
    await refused(rejectRequest(offered.owner, offered.request.id, "No"), "REQUEST_CHANGED");
  });
});

describe("reviewing workers", () => {
  test("a decision counts only for the version on screen", async () => {
    const { category } = await repair();
    const admin = await person("SUPER_ADMIN");
    const applicant = await worker(category.id, "Applicant", false);
    const area = await db.workerServiceArea.findFirstOrThrow({ where: { workerId: applicant.id } });
    await submitProfile(applicant, { bio: "Electrician now", yearsOfExperience: 1, categoryIds: [category.id], areaIds: [area.areaId] });
    await refused(reviewProfile(admin, applicant.id, 1, "APPROVED", null), "PROFILE_CHANGED");
    await refused(reviewProfile(admin, applicant.id, 2, "CHANGES_REQUESTED", null), "REASON_REQUIRED", "reason");
    await refused(reviewProfile(applicant, applicant.id, 2, "APPROVED", null), "NOT_ALLOWED");
    await reviewProfile(admin, applicant.id, 2, "CHANGES_REQUESTED", "Add your licence number");
    expect(await db.workerProfile.findUnique({ where: { id: applicant.id } })).toMatchObject({ status: "CHANGES_REQUESTED", decisionReason: "Add your licence number" });
    expect(await told(applicant)).toEqual(["workerProfileReviewed"]);
    await refused(reviewProfile(admin, applicant.id, 2, "APPROVED", null), "PROFILE_CHANGED");
  });
});

describe("the profile of an approved worker", () => {
  async function approved() {
    const { category } = await repair();
    const viewer = await worker(category.id, "Approved");
    const { areaId } = await db.workerServiceArea.findFirstOrThrow({ where: { workerId: viewer.id } });
    const saved = { bio: "Ten years of plumbing", yearsOfExperience: 10, categoryIds: [category.id], areaIds: [areaId] };
    const profile = () => db.workerProfile.findUniqueOrThrow({ where: { id: viewer.id }, select: { status: true, currentRevision: true } });
    return { viewer, saved, profile };
  }

  test("sent without a change, stays approved, and nobody is asked to check it", async () => {
    const { viewer, saved, profile } = await approved();
    const admin = await person("SUPER_ADMIN");
    expect(await submitProfile(viewer, saved)).toBe(false);
    // Saved by an older version, with the line ends of the browser.
    await db.workerProfile.update({ where: { id: viewer.id }, data: { bio: "Ten years\r\nof plumbing " } });
    expect(await submitProfile(viewer, { ...saved, bio: "Ten years\nof plumbing" })).toBe(false);
    expect(await profile()).toEqual({ status: "APPROVED", currentRevision: 1 });
    expect(await db.workerSubmission.count({ where: { workerId: viewer.id } })).toBe(1);
    expect(await db.notification.count({ where: { recipientId: admin.id, resourceId: { startsWith: viewer.id } } })).toBe(0);
  });

  test("stays approved when it is sent without a change after a trade and an area were switched off", async () => {
    const { viewer, saved, profile } = await approved();
    const [oldTrade, { areaId: oldArea }] = [await trade(), await db.workerServiceArea.findFirstOrThrow({ where: { workerId: (await worker(saved.categoryIds[0], "Elsewhere")).id } })];
    await db.workerCategory.create({ data: { workerId: viewer.id, categoryId: oldTrade.id, yearsOfExperience: 10 } });
    await db.workerServiceArea.create({ data: { workerId: viewer.id, areaId: oldArea } });
    await db.serviceCategory.update({ where: { id: oldTrade.id }, data: { isActive: false } });
    await db.serviceArea.update({ where: { id: oldArea }, data: { isActive: false } });
    // The form offers only what is switched on.
    expect(await submitProfile(viewer, saved)).toBe(false);
    expect(await profile()).toEqual({ status: "APPROVED", currentRevision: 1 });
  });

  test("sent with a change, is checked again, but the same change is not sent twice", async () => {
    const { viewer, saved, profile } = await approved();
    const admin = await person("SUPER_ADMIN");
    for (const change of [{ bio: "Also heating" }, { bio: null }, { yearsOfExperience: 11 }, { categoryIds: [(await trade()).id, ...saved.categoryIds] }]) {
      const before = await profile();
      expect(await submitProfile(viewer, { ...saved, ...change })).toBe(true);
      expect(await profile()).toEqual({ status: "PENDING_REVIEW", currentRevision: before.currentRevision + 1 });
    }
    expect(await submitProfile(viewer, { ...saved, bio: "The last version" })).toBe(true);
    const { currentRevision } = await profile();
    expect(await submitProfile(viewer, { ...saved, bio: "The last version" })).toBe(false);
    await reviewProfile(admin, viewer.id, currentRevision, "CHANGES_REQUESTED", "Which licence?");
    expect((await ownProfile(viewer)).profile).toMatchObject({ status: "CHANGES_REQUESTED", decisionReason: "Which licence?" });
    // The administrator asked for something. Sending the same again is then an answer.
    expect(await submitProfile(viewer, { ...saved, bio: "The last version" })).toBe(true);
    // The question is answered, so the worker does not read it again.
    expect((await ownProfile(viewer)).profile).toMatchObject({ status: "PENDING_REVIEW", decisionReason: null });
    expect(await db.workerProfile.findUniqueOrThrow({ where: { id: viewer.id } })).toMatchObject({ decisionReason: null });
    // An earlier version of the app kept it.
    await db.workerProfile.update({ where: { id: viewer.id }, data: { decisionReason: "Which licence?" } });
    expect((await ownProfile(viewer)).profile).toMatchObject({ decisionReason: null });
  });

  test("can be opened by owners who have an offer from the worker, without the text that is still being checked", async () => {
    const { owner, tenant, plumber, category, request } = await repair("offered");
    const { areaId } = await db.workerServiceArea.findFirstOrThrow({ where: { workerId: plumber.id } });
    expect(await workerPage(owner, plumber.id)).toMatchObject({ name: "Plumber", isAvailable: true, bio: "Ten years of plumbing" });
    await submitProfile(plumber, { bio: "UNCHECKED", yearsOfExperience: 40, categoryIds: [category.id], areaIds: [areaId] });
    expect(await workerPage(owner, plumber.id)).toMatchObject({ name: "Plumber", isAvailable: false, bio: null, years: 0, categories: [], areas: [], reviews: [] });
    for (const viewer of [tenant, await person("OWNER"), await person("SUPER_ADMIN")]) expect(await workerPage(viewer, plumber.id)).toBeNull();
    const link = async () => (await requestDetails(owner, request.id))?.round?.offers[0].hasPage;
    expect(await link()).toBe(true);
    await db.user.update({ where: { id: plumber.id }, data: { isActive: false } });
    expect(await link()).toBe(false);
  });
});

describe("notifications", () => {
  test("open the page they are about, and only for their reader", async () => {
    const { owner, tenant, plumber, request, tenderId } = await repair("chosen");
    const find = (recipientId: string, messageKey: string) => db.notification.findFirstOrThrow({ where: { recipientId, messageKey } });
    const mine = await find(tenant.id, "workerAssigned");
    await refused(openNotification(owner, mine.id), "NOT_FOUND");
    expect(await openNotification(tenant, mine.id)).toBe(`/requests/${request.id}`);
    expect((await db.notification.findUniqueOrThrow({ where: { id: mine.id } })).readAt).not.toBeNull();
    expect(await openNotification(plumber, (await find(plumber.id, "tenderInvitationReceived")).id)).toBe(`/tenders/${tenderId}`);
    expect(await openNotification(owner, (await find(owner.id, "membershipRequested")).id)).toBe("/properties");
  });
});
