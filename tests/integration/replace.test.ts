import { describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { openRequests, pastJob, requestDetails } from "@/server/queries/requests";
import { tenderDetails, tendersFor } from "@/server/queries/tenders";
import { workerPage } from "@/server/queries/workers";
import { submitOffer } from "@/server/services/offers";
import { addComment, closeRequest } from "@/server/services/requests";
import { awardOffer, changeTender, closeTender, openTender } from "@/server/services/tenders";
import { confirmWork, finishWork, giveBackJob, sendBackWork, startWork, takeBackJob } from "@/server/services/work";
import { days, jobOf, offer, person, refused, repair, statusOf, told, worker } from "./world";

/** The plumber got the job, and other workers had sent offers too. */
async function chosenAmong(names: string[], validUntil = days(7)) {
  const world = await repair("offered");
  const others = await Promise.all(names.map((name) => worker(world.category.id, name)));
  await changeTender(world.owner, world.tenderId, { workerIds: others.map(({ id }) => id), openToAll: false, deadline: null });
  for (const other of others) await submitOffer(other, world.tenderId, offer({ totalAgorot: 20_000, validUntil }));
  await awardOffer(world.owner, world.offerId, 1);
  const choose = async (viewer: Viewer) => {
    const { id, version } = await db.offer.findFirstOrThrow({ where: { workerId: viewer.id, procurement: { requestId: world.request.id } }, orderBy: { createdAt: "desc" } });
    await awardOffer(world.owner, id, version);
  };
  return { ...world, others, choose };
}

const seenBy = async (viewer: Viewer, requestId: string) => (await requestDetails(viewer, requestId))?.feed.map((item) => (item.kind === "event" ? item.action : item.text));

describe("replacing a worker who does not come", () => {
  test("the owner takes the job back, and chooses another offer that is still valid", async () => {
    const { owner, tenant, plumber, request, others: [second], choose } = await chosenAmong(["Second"]);
    await takeBackJob(owner, request.id, "He never came");
    expect(await statusOf(request.id)).toBe("PROCUREMENT");
    expect(await openRequests(owner)).toMatchObject([{ step: "chooseOffer", mine: true, offers: 1, lapsedOffers: 0, workerName: null }]);
    expect(await told(plumber)).toContain("jobTakenBack");
    expect(await told(tenant)).toContain("workerReplaced");
    expect(await told(second)).toEqual(expect.arrayContaining(["offerNotSelected", "offerOpenAgain"]));

    await choose(second);
    expect((await requestDetails(tenant, request.id))?.work).toMatchObject({ workerId: second.id });
    expect(await db.workOrder.findMany({ where: { requestId: request.id }, orderBy: { assignedAt: "asc" } })).toMatchObject([
      { workerId: plumber.id, endedAt: expect.any(Date), endedById: owner.id, endReason: "He never came" },
      { workerId: second.id, endedAt: null },
    ]);
  });

  test("without another valid offer, the owner asks for new ones, and can choose the same worker again", async () => {
    const { owner, plumber, request, others: [second] } = await chosenAmong(["Second"]);
    await db.offer.updateMany({ where: { workerId: second.id }, data: { validUntil: days(-1) } });
    await takeBackJob(owner, request.id, "He never came");
    expect(await openRequests(owner)).toMatchObject([{ step: "findWorker", mine: true }]);
    expect(await requestDetails(owner, request.id)).toMatchObject({ round: null, work: null, can: { findWorker: true, takeBack: false, cancel: true } });
    expect(await told(second)).not.toContain("offerOpenAgain");

    await openTender(owner, { requestId: request.id, mode: "INVITED", workerIds: [plumber.id], title: "Leak", brief: "Leak", deadline: null });
    const [{ id: tenderId }] = (await tendersFor(plumber)).fresh;
    await submitOffer(plumber, tenderId, offer());
    await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { procurementId: tenderId } })).id, 1);
    expect(await jobOf(request.id)).toMatchObject({ workerId: plumber.id });
    expect(await seenBy(plumber, request.id)).toEqual(["REPORTED", "WORKER_CHOSEN"]);
  });

  test("the worker gives the job back with a reason, and everyone hears about it", async () => {
    const { owner, tenant, plumber, request, tenderId } = await repair("chosen");
    expect(await requestDetails(plumber, request.id)).toMatchObject({ can: { giveBack: true, takeBack: false } });
    expect(await giveBackJob(plumber, request.id, "My car broke down")).toBe(tenderId);
    expect(await told(owner)).toContain("jobGivenBack");
    expect(await told(tenant)).toContain("workerReplaced");
    for (const viewer of [owner, tenant]) {
      expect((await requestDetails(viewer, request.id))?.feed).toContainEqual(expect.objectContaining({ action: "JOB_GIVEN_BACK", author: plumber.name, reason: "My car broke down" }));
    }
    expect(await tenderDetails(plumber, tenderId)).toMatchObject({ result: "givenBack", endReason: "My car broke down" });
  });

  test("also works after the work started, and after the tenant sent it back", async () => {
    const { owner, tenant, plumber, request, others: [second], choose } = await chosenAmong(["Second"]);
    await startWork(plumber, request.id);
    await finishWork(plumber, request.id, null);
    await refused(takeBackJob(owner, request.id, "No"), "REQUEST_CHANGED");
    await refused(giveBackJob(plumber, request.id, "No"), "REQUEST_CHANGED");
    await sendBackWork(tenant, request.id, "It still drips");
    await takeBackJob(owner, request.id, "He does not answer");

    await choose(second);
    await startWork(second, request.id);
    await finishWork(second, request.id, null);
    await confirmWork(tenant, request.id);
    await closeRequest(owner, request.id);
    // The repair counts for the worker who finished it.
    expect(await workerPage(owner, second.id)).toMatchObject({ completed: 1 });
    expect(await workerPage(owner, plumber.id)).toMatchObject({ completed: 0 });
    expect(await db.workOrder.findFirst({ where: { workerId: plumber.id } })).toMatchObject({ closedAt: null });
    expect(await told(plumber)).not.toContain("requestClosed");
  });

  test("only the owner and the chosen worker can end a job, and only once", async () => {
    const { owner, tenant, plumber, category, request } = await repair("chosen");
    await refused(takeBackJob(tenant, request.id, "No"), "NOT_ALLOWED");
    await refused(takeBackJob(plumber, request.id, "No"), "NOT_ALLOWED");
    await refused(giveBackJob(owner, request.id, "No"), "NOT_ALLOWED");
    await refused(takeBackJob(await person("OWNER"), request.id, "No"), "NOT_FOUND");
    await refused(giveBackJob(await worker(category.id, "Other"), request.id, "No"), "NOT_FOUND");
    const results = await Promise.allSettled([takeBackJob(owner, request.id, "He never came"), giveBackJob(plumber, request.id, "I can't come")]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await db.auditEvent.count({ where: { resourceId: request.id, action: { in: ["JOB_TAKEN_BACK", "JOB_GIVEN_BACK"] } } })).toBe(1);
    await refused(takeBackJob(owner, request.id, "Again"), "REQUEST_CHANGED");
  });

  test("a request has one worker at a time", async () => {
    const { request, plumber } = await repair("chosen");
    const { amountAgorot, scope, offerVersion, locationSnapshot } = (await jobOf(request.id))!;
    const second = { requestId: request.id, workerId: plumber.id, acceptedOfferId: `second ${request.id}`, amountAgorot, scope, offerVersion, locationSnapshot };
    await expect(db.workOrder.create({ data: second })).rejects.toMatchObject({ code: "P2002" });
  });

  test("workers who were not chosen hear it every time", async () => {
    const { owner, request, others: [second, third], choose } = await chosenAmong(["Second", "Third"]);
    await takeBackJob(owner, request.id, "He never came");
    await choose(second);
    expect((await told(third)).filter((key) => key.startsWith("offer"))).toEqual(["offerNotSelected", "offerOpenAgain", "offerNotSelected"]);
  });
});

describe("after a worker was replaced", () => {
  test("the earlier worker reads why, and does not see the address or the names any more", async () => {
    const { owner, tenant, plumber, request, tenderId } = await chosenAmong(["Second"]);
    await takeBackJob(owner, request.id, "He never came");
    expect(await requestDetails(plumber, request.id)).toBeNull();
    expect(await openRequests(plumber)).toEqual([]);
    const page = await tenderDetails(plumber, tenderId);
    expect(page).toMatchObject({ result: "takenBack", endReason: "He never came", jobId: null, canOffer: false });
    for (const secret of ["Olive Tower", "12 Jaffa Street", tenant.name, owner.name, request.id]) expect(JSON.stringify(page)).not.toContain(secret);
    // Links to the job lead to that page.
    expect(await pastJob(plumber, request.id)).toBe(tenderId);
    for (const viewer of [owner, tenant, await person("WORKER")]) expect(await pastJob(viewer, request.id)).toBeNull();
  });

  test("the earlier worker is not asked again in the same round, and does not count as someone who can answer", async () => {
    const { owner, plumber, category, request, tenderId, others: [second] } = await chosenAmong(["Second"]);
    await takeBackJob(owner, request.id, "He never came");
    expect(await tendersFor(plumber)).toEqual({ fresh: [], sent: [], declined: [] });
    await refused(submitOffer(plumber, tenderId, offer()), "TENDER_CLOSED");
    await db.offer.updateMany({ where: { workerId: second.id }, data: { state: "WITHDRAWN" } });
    await db.tenderInvitation.updateMany({ where: { workerId: second.id }, data: { response: "DECLINED" } });
    expect(await openRequests(owner)).toMatchObject([{ step: "inviteOthers" }]);
    await changeTender(owner, tenderId, { workerIds: [], openToAll: true, deadline: null });
    expect(await openRequests(owner)).toMatchObject([{ step: "noWorkers" }]);
    expect(await tendersFor(plumber)).toEqual({ fresh: [], sent: [], declined: [] });
    await worker(category.id, "Approved later");
    expect(await openRequests(owner)).toMatchObject([{ step: "sendOffers" }]);
  });

  test("the new worker reads only what belongs to their own time", async () => {
    const { owner, tenant, plumber, request, others: [second], choose } = await chosenAmong(["Second"]);
    await startWork(plumber, request.id);
    await addComment(tenant, request.id, "Where are you?", "JOB_PARTICIPANTS");
    await takeBackJob(owner, request.id, "He never came");
    // Nobody has the job now, so this stays between the tenant and the owner.
    await addComment(tenant, request.id, "Please find somebody better", "JOB_PARTICIPANTS");
    await choose(second);
    await addComment(tenant, request.id, "The key is with the neighbour", "JOB_PARTICIPANTS");
    expect(await seenBy(second, request.id)).toEqual(["REPORTED", "WORKER_CHOSEN", "The key is with the neighbour"]);
    expect(await seenBy(tenant, request.id)).toEqual([
      "REPORTED",
      "TENDER_OPENED",
      "TENDER_CHANGED",
      "WORKER_CHOSEN",
      "WORK_STARTED",
      "Where are you?",
      "JOB_TAKEN_BACK",
      "Please find somebody better",
      "WORKER_CHOSEN",
      "The key is with the neighbour",
    ]);
  });
});

describe("a worker who has not started", () => {
  const plan = (requestId: string, data: { schedule: string | null; assignedAt?: Date }) => db.workOrder.updateMany({ where: { requestId }, data });

  test("waits for the owner once the planned day has passed, and everyone reads that the work has not started", async () => {
    const { owner, tenant, plumber, request } = await repair("chosen");
    expect(await openRequests(owner)).toMatchObject([{ step: "startWork", mine: false, isLate: false }]);
    await plan(request.id, { schedule: days(-1).toISOString() });
    expect(await openRequests(owner)).toMatchObject([{ step: "lateStart", mine: true, isLate: true }]);
    expect(await openRequests(tenant)).toMatchObject([{ step: "startWork", mine: false, isLate: true }]);
    expect(await openRequests(plumber)).toMatchObject([{ step: "startWork", mine: true, isLate: true }]);
    await startWork(plumber, request.id);
    expect(await openRequests(owner)).toMatchObject([{ step: "finishWork", mine: false, isLate: false }]);
  });

  test("waits for the owner after a week when no day was planned", async () => {
    const { owner, request } = await repair("chosen");
    await plan(request.id, { schedule: null, assignedAt: days(-6) });
    expect(await openRequests(owner)).toMatchObject([{ step: "startWork", mine: false }]);
    await plan(request.id, { schedule: null, assignedAt: days(-7) });
    expect(await openRequests(owner)).toMatchObject([{ step: "lateStart", mine: true }]);
  });
});

describe("since when a request has been waiting", () => {
  const since = async (viewer: Viewer) => (await openRequests(viewer))[0].since;
  const lastStep = (id: string, updatedAt: Date) => db.maintenanceRequest.update({ where: { id }, data: { updatedAt } });

  test("counts from the last step", async () => {
    const { owner, tenant, request } = await repair("chosen");
    await lastStep(request.id, days(-100));
    const { updatedAt } = await db.maintenanceRequest.findUniqueOrThrow({ where: { id: request.id } });
    expect(await since(tenant)).toEqual(updatedAt);
    await takeBackJob(owner, request.id, "He never came");
    expect((await since(owner)).getTime()).toBeGreaterThan(days(-1).getTime());
  });

  test("counts from the first offer when the owner has to choose, and from the last day when none came", async () => {
    const offered = await repair("offered");
    await lastStep(offered.request.id, days(-5));
    const { createdAt } = await db.offer.update({ where: { id: offered.offerId }, data: { createdAt: days(-2) } });
    expect(await since(offered.owner)).toEqual(createdAt);

    const unanswered = await repair("offers");
    await lastStep(unanswered.request.id, days(-5));
    const { deadline } = await db.procurement.update({ where: { id: unanswered.tenderId }, data: { deadline: days(-1) } });
    expect(await since(unanswered.owner)).toEqual(deadline);
  });

  test("starts again when the owner stops taking offers", async () => {
    const { owner, request, tenderId } = await repair("offers");
    await lastStep(request.id, days(-5));
    await closeTender(owner, tenderId);
    expect((await since(owner)).getTime()).toBeGreaterThan(days(-1).getTime());
  });
});
