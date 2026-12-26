import { describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { listPeople, personDetails } from "@/server/queries/people";
import { openRequests, requestDetails } from "@/server/queries/requests";
import { listWorkers, ownProfile, pendingProfiles, reviewsOf, workerPage, workerRecords } from "@/server/queries/workers";
import { hideComment, hideRating, reinstateWorker, showComment, showRating, suspendWorker, switchOff, switchOn } from "@/server/services/people";
import { addComment, closeRequest } from "@/server/services/requests";
import { submitOffer } from "@/server/services/offers";
import { awardOffer, changeTender, openTender } from "@/server/services/tenders";
import { confirmWork, finishWork, rateWorker, sendBackWork, startWork, takeBackJob } from "@/server/services/work";
import { reviewProfile, submitProfile } from "@/server/services/workers";
import { days, offer, person, refused, repair, statusOf, told, worker } from "./world";

const admin = () => person("SUPER_ADMIN", "Admin");
const statusOfWorker = async ({ id }: Viewer) => (await db.workerProfile.findUniqueOrThrow({ where: { id } })).status;
const rowOf = async (viewer: Viewer, requestId: string) => (await openRequests(viewer)).find((row) => row.id === requestId);
const login = ({ id }: Viewer) => db.session.create({ data: { userId: id, token: `${id}-${Math.random()}`, expiresAt: days(1) } });

test("only administrators can look people up or change anything here", async () => {
  const { owner, tenant, plumber, request } = await repair("chosen");
  await addComment(owner, request.id, "When do you come?", "JOB_PARTICIPANTS");
  const comment = await db.comment.findFirstOrThrow({ where: { requestId: request.id } });
  for (const viewer of [owner, tenant, plumber]) {
    for (const action of [
      () => listPeople(viewer),
      () => personDetails(viewer, tenant.id),
      () => suspendWorker(viewer, plumber.id, "Because"),
      () => reinstateWorker(viewer, plumber.id),
      () => switchOff(viewer, tenant.id, "Because"),
      () => switchOn(viewer, tenant.id),
      () => hideComment(viewer, comment.id, "Because"),
      () => showComment(viewer, comment.id),
      () => hideRating(viewer, "tenant", "x", "Because"),
      () => showRating(viewer, "tenant", "x"),
    ])
      await refused(action(), "NOT_ALLOWED");
  }
});

describe("suspending a worker", () => {
  test("they get no new work, read the reason, and can't send their profile again", async () => {
    const boss = await admin();
    const { owner, plumber, category, tenderId, offerId } = await repair("offered");
    await suspendWorker(boss, plumber.id, "Three complaints about unpaid parts");

    expect((await listWorkers(owner, { categoryId: category.id })).rows).toEqual([]);
    await refused(awardOffer(owner, offerId, 1), "WORKER_NOT_AVAILABLE");
    await refused(submitOffer(plumber, tenderId, offer({ totalAgorot: 9_900 })), "PROFILE_NOT_APPROVED");
    await refused(submitProfile(plumber, { bio: "New", yearsOfExperience: 1, categoryIds: [category.id], areaIds: [(await db.workerServiceArea.findFirstOrThrow({ where: { workerId: plumber.id } })).areaId] }), "NOT_ALLOWED");
    expect((await ownProfile(plumber)).profile).toMatchObject({ status: "SUSPENDED", decisionReason: "Three complaints about unpaid parts" });
    expect((await told(plumber)).at(-1)).toBe("workerSuspended");
  });

  test("running jobs go on: the worker finishes them, and the owner is told and can replace the worker", async () => {
    const boss = await admin();
    const { owner, tenant, plumber, request } = await repair("chosen");
    await suspendWorker(boss, plumber.id, "Three complaints");

    expect((await told(owner)).at(-1)).toBe("jobWorkerSuspended");
    expect(await told(tenant)).not.toContain("jobWorkerSuspended");
    expect((await requestDetails(owner, request.id))?.work).toMatchObject({ isSuspended: true });
    // The reason is between the administrator and the worker, and only the owner has to decide something.
    expect(JSON.stringify(await requestDetails(owner, request.id))).not.toContain("Three complaints");
    expect((await requestDetails(tenant, request.id))?.work).toMatchObject({ isSuspended: false });
    expect(await rowOf(owner, request.id)).toMatchObject({ step: "startWork", mine: false });

    await startWork(plumber, request.id);
    await finishWork(plumber, request.id, null);
    await confirmWork(tenant, request.id);
    expect(await statusOf(request.id)).toBe("TENANT_CONFIRMED");
  });

  test("the owner of a running job can take it back", async () => {
    const { owner, plumber, request } = await repair("working");
    await suspendWorker(await admin(), plumber.id, "Complaints");
    await takeBackJob(owner, request.id, "I want somebody else");
    expect(await rowOf(owner, request.id)).toMatchObject({ step: "findWorker", mine: true });
  });

  test("only the owners of running jobs hear about it, once for every job", async () => {
    const finished = await repair("finished");
    await suspendWorker(await admin(), finished.plumber.id, "Complaints");
    expect(await told(finished.owner)).not.toContain("jobWorkerSuspended");
  });

  test("lifting it puts an approved worker back to work", async () => {
    const boss = await admin();
    const { owner, plumber, category, offerId } = await repair("offered");
    await suspendWorker(boss, plumber.id, "A mistake");
    await reinstateWorker(boss, plumber.id);
    expect((await ownProfile(plumber)).profile).toMatchObject({ status: "APPROVED", decisionReason: null });
    expect((await told(plumber)).at(-1)).toBe("workerReinstated");
    expect((await listWorkers(owner, { categoryId: category.id })).rows).toHaveLength(1);
    await awardOffer(owner, offerId, 1);
  });

  test("a profile that nobody has approved yet is checked first", async () => {
    const boss = await admin();
    const { plumber, category } = await repair("reported");
    const areaIds = [(await db.workerServiceArea.findFirstOrThrow({ where: { workerId: plumber.id } })).areaId];
    await submitProfile(plumber, { bio: "Now also electricity", yearsOfExperience: 10, categoryIds: [category.id], areaIds });
    await suspendWorker(boss, plumber.id, "Complaints");
    expect((await pendingProfiles(boss)).map(({ id }) => id)).not.toContain(plumber.id);
    await reinstateWorker(boss, plumber.id);
    expect(await statusOfWorker(plumber)).toBe("PENDING_REVIEW");
    expect((await pendingProfiles(boss)).map(({ id }) => id)).toContain(plumber.id);
  });

  test("when the same profile waits again, administrators are told, and the worker reads the second answer too", async () => {
    const boss = await admin();
    const { category } = await repair("reported");
    const applicant = await worker(category.id, "Applicant", false);
    const answers = async () =>
      (await db.notification.findMany({ where: { recipientId: applicant.id, messageKey: "workerProfileReviewed" }, orderBy: { createdAt: "asc" } })).map(({ parameters }) => parameters);
    const waiting = () => db.notification.findMany({ where: { recipientId: boss.id, messageKey: "workerProfileSubmitted", resourceId: { startsWith: applicant.id } }, select: { parameters: true } });

    await reviewProfile(boss, applicant.id, 1, "CHANGES_REQUESTED", "Which licence?");
    const before = (await waiting()).length;
    await suspendWorker(boss, applicant.id, "Complaints");
    await reinstateWorker(boss, applicant.id);
    expect(await waiting()).toHaveLength(before + 1);
    expect((await waiting()).at(-1)).toEqual({ parameters: { actorName: "Applicant" } });
    await reviewProfile(boss, applicant.id, 1, "APPROVED", null);
    expect(await answers()).toEqual([{ decision: "CHANGES_REQUESTED" }, { decision: "APPROVED" }]);

    // An approved profile does not wait for anybody.
    await suspendWorker(boss, applicant.id, "Complaints");
    await reinstateWorker(boss, applicant.id);
    expect(await waiting()).toHaveLength(before + 1);
  });

  test("workers whose approval was saved without its version come back approved", async () => {
    const boss = await admin();
    const { plumber } = await repair("reported");
    await db.workerProfile.update({ where: { id: plumber.id }, data: { approvedRevision: null } });
    await suspendWorker(boss, plumber.id, "Complaints");
    await reinstateWorker(boss, plumber.id);
    expect(await statusOfWorker(plumber)).toBe("APPROVED");
  });

  test("it works once, and only for a worker with a profile", async () => {
    const boss = await admin();
    const { owner, plumber } = await repair("reported");
    await refused(reinstateWorker(boss, plumber.id), "ALREADY_DECIDED");
    await suspendWorker(boss, plumber.id, "Complaints");
    await refused(suspendWorker(boss, plumber.id, "Again"), "ALREADY_DECIDED");
    for (const { id } of [owner, await person("WORKER")]) await refused(suspendWorker(boss, id, "Because"), "NOT_FOUND");
  });
});

describe("switching an account off", () => {
  test("ends every session at once, and nobody finds or chooses the worker", async () => {
    const boss = await admin();
    const { owner, plumber, category, offerId } = await repair("offered");
    await Promise.all([login(plumber), login(plumber), login(owner)]);
    await switchOff(boss, plumber.id, "Asked for money outside the app");
    expect(await db.session.count({ where: { userId: plumber.id } })).toBe(0);
    expect(await db.session.count({ where: { userId: owner.id } })).toBe(1);
    expect((await listWorkers(owner, { categoryId: category.id })).rows).toEqual([]);
    expect(await workerPage(owner, plumber.id)).toBeNull();
    await refused(awardOffer(owner, offerId, 1), "WORKER_NOT_AVAILABLE");
  });

  test.each(["chosen", "working"] as const)("a job that is %s waits for the owner, who replaces the worker", async (stage) => {
    const boss = await admin();
    const { owner, tenant, plumber, request } = await repair(stage);
    await db.$executeRaw`UPDATE "MaintenanceRequest" SET "updatedAt" = ${days(-20)} WHERE "id" = ${request.id}`;
    await switchOff(boss, plumber.id, "Asked for money outside the app");

    const row = await rowOf(owner, request.id);
    expect(row).toMatchObject({ step: "workerGone", mine: true, isLate: false });
    expect(row!.since.getTime()).toBeGreaterThan(days(-1).getTime());
    expect(await rowOf(tenant, request.id)).toMatchObject({ step: "workerGone", mine: false, who: "manager" });
    expect((await told(owner)).at(-1)).toBe("jobWorkerGone");
    expect(JSON.stringify(await requestDetails(owner, request.id))).not.toContain("Asked for money");

    await takeBackJob(owner, request.id, "The worker can't come any more");
    expect(await rowOf(owner, request.id)).toMatchObject({ step: "findWorker", mine: true });
  });

  test("a job that was finished before can come back from the tenant, and then waits for the owner too", async () => {
    const { owner, tenant, plumber, request } = await repair("finished");
    await switchOff(await admin(), plumber.id, "Complaints");
    expect(await told(owner)).not.toContain("jobWorkerGone");
    expect(await rowOf(tenant, request.id)).toMatchObject({ step: "confirmWork", mine: true });
    await sendBackWork(tenant, request.id, "Still leaking");
    expect(await rowOf(owner, request.id)).toMatchObject({ step: "workerGone", mine: true });
  });

  test("switching it on again gives the running jobs back", async () => {
    const boss = await admin();
    const { owner, plumber, request } = await repair("working");
    await switchOff(boss, plumber.id, "The wrong person");
    await switchOn(boss, plumber.id);
    expect(await rowOf(owner, request.id)).toMatchObject({ step: "finishWork", mine: false });
    await finishWork(plumber, request.id, null);
  });

  test("a suspension stays when the account goes off and on again", async () => {
    const boss = await admin();
    const { plumber } = await repair("reported");
    await suspendWorker(boss, plumber.id, "Complaints");
    await switchOff(boss, plumber.id, "More complaints");
    await switchOn(boss, plumber.id);
    expect(await statusOfWorker(plumber)).toBe("SUSPENDED");
  });

  test("works for owners and tenants, once, and leaves their homes and requests alone", async () => {
    const boss = await admin();
    const { owner, tenant, request } = await repair("offers");
    for (const { id } of [owner, tenant]) {
      await refused(switchOn(boss, id), "ALREADY_DECIDED");
      await switchOff(boss, id, "Insults");
      await refused(switchOff(boss, id, "Insults"), "ALREADY_DECIDED");
    }
    expect(await statusOf(request.id)).toBe("PROCUREMENT");
    expect(await db.tenancy.count({ where: { tenantId: tenant.id, endedAt: null } })).toBe(1);
    for (const { id } of [owner, tenant]) await switchOn(boss, id);
    expect(await db.user.count({ where: { id: { in: [owner.id, tenant.id] }, isActive: true } })).toBe(2);
  });

  test("never locks an administrator out", async () => {
    const [boss, colleague] = [await admin(), await admin()];
    for (const { id } of [boss, colleague]) await refused(switchOff(boss, id, "Because"), "NOT_ALLOWED");
    await refused(switchOff(boss, "nobody", "Because"), "NOT_FOUND");
    await refused(switchOn(boss, "nobody"), "NOT_FOUND");
  });
});

describe("hiding what somebody wrote", () => {
  async function rated() {
    const world = await repair("finished");
    await confirmWork(world.tenant, world.request.id);
    await closeRequest(world.owner, world.request.id);
    await rateWorker(world.tenant, world.request.id, 1, "This man is an idiot");
    await rateWorker(world.owner, world.request.id, 5, "Clean work");
    const mean = await db.tenantFeedback.findFirstOrThrow({ where: { workerId: world.plumber.id } });
    return { ...world, boss: await admin(), mean };
  }

  test("a hidden rating is gone for everyone and does not count, and its author reads why", async () => {
    const { boss, plumber, owner, tenant, request, mean } = await rated();
    expect((await workerRecords([plumber.id])).get(plumber.id)).toMatchObject({ rating: 3, ratings: 2 });
    await hideRating(boss, "tenant", mean.id, "Insulting");
    expect((await workerRecords([plumber.id])).get(plumber.id)).toMatchObject({ rating: 5, ratings: 1 });
    for (const seen of [await reviewsOf(plumber.id), await workerPage(owner, plumber.id), await ownProfile(plumber), await requestDetails(owner, request.id), await requestDetails(plumber, request.id)]) {
      expect(JSON.stringify(seen)).not.toContain("idiot");
    }
    // The author still sees it, with the remark that nobody else does.
    expect((await requestDetails(tenant, request.id))?.work?.ratings.tenant).toMatchObject({ rating: 1, isHidden: true });
    expect((await requestDetails(tenant, request.id))?.can.rate).toBe(false);
    const note = await db.notification.findFirstOrThrow({ where: { recipientId: tenant.id, messageKey: "ratingHidden" } });
    expect(note.parameters).toMatchObject({ requestId: request.id, reason: "Insulting" });
    expect((await personDetails(boss, plumber.id))?.ratings.find(({ id }) => id === mean.id)).toMatchObject({ comment: "This man is an idiot", hiddenReason: "Insulting", isHidden: true });

    await refused(hideRating(boss, "tenant", mean.id, "Again"), "ALREADY_DECIDED");
    await showRating(boss, "tenant", mean.id);
    await refused(showRating(boss, "tenant", mean.id), "ALREADY_DECIDED");
    expect((await workerRecords([plumber.id])).get(plumber.id)).toMatchObject({ rating: 3, ratings: 2 });
  });

  test("an owner's rating can be hidden too", async () => {
    const { boss, plumber, owner, request } = await rated();
    const { id } = await db.ownerFeedback.findFirstOrThrow({ where: { workerId: plumber.id } });
    await hideRating(boss, "owner", id, "Paid for it");
    expect((await workerRecords([plumber.id])).get(plumber.id)).toMatchObject({ rating: 1, ratings: 1 });
    expect((await requestDetails(owner, request.id))?.work?.ratings.owner).toMatchObject({ isHidden: true });
    expect((await told(owner)).at(-1)).toBe("ratingHidden");
    await refused(hideRating(boss, "owner", "nothing", "Because"), "NOT_FOUND");
  });

  test("a hidden comment is gone for everyone except administrators, and can come back", async () => {
    const boss = await admin();
    const { owner, tenant, plumber, request } = await repair("chosen");
    await addComment(tenant, request.id, "You are all thieves", "JOB_PARTICIPANTS");
    const { id } = await db.comment.findFirstOrThrow({ where: { requestId: request.id } });
    const reads = async (viewer: Viewer) => (await requestDetails(viewer, request.id))!.feed.filter((item) => item.kind === "comment");
    expect((await requestDetails(boss, request.id))?.can.moderate).toBe(true);
    expect((await requestDetails(owner, request.id))?.can.moderate).toBe(false);

    await hideComment(boss, id, "Insulting");
    for (const viewer of [owner, tenant, plumber]) expect(await reads(viewer)).toEqual([]);
    expect(await reads(boss)).toMatchObject([{ text: "You are all thieves", isHidden: true, hiddenReason: "Insulting" }]);
    const note = await db.notification.findFirstOrThrow({ where: { recipientId: tenant.id, messageKey: "commentHidden" } });
    expect(note.parameters).toMatchObject({ requestId: request.id, reason: "Insulting" });

    await refused(hideComment(boss, id, "Again"), "ALREADY_DECIDED");
    await showComment(boss, id);
    await refused(showComment(boss, id), "ALREADY_DECIDED");
    expect(await reads(plumber)).toMatchObject([{ text: "You are all thieves", isHidden: false }]);
  });

  test("private comments stay between the tenant and the owner, also here", async () => {
    const boss = await admin();
    const { tenant, request } = await repair("chosen");
    await addComment(tenant, request.id, "The key is under the mat", "TENANT_OWNER");
    const { id } = await db.comment.findFirstOrThrow({ where: { requestId: request.id } });
    await refused(hideComment(boss, id, "Because"), "NOT_FOUND");
    expect(JSON.stringify(await requestDetails(boss, request.id))).not.toContain("under the mat");
  });
});

describe("looking somebody up", () => {
  const ids = async (viewer: Viewer, query: Parameters<typeof listPeople>[1]) => (await listPeople(viewer, query)).rows.map(({ id }) => id);

  test("by part of the name or email, in any case, newest first", async () => {
    const boss = await admin();
    const mark = Math.random().toString(36).slice(2, 10);
    const first = await person("TENANT", `Lina ${mark}`);
    const second = await person("OWNER", `Omar ${mark}`);
    await db.user.update({ where: { id: first.id }, data: { createdAt: days(-1) } });
    expect(await ids(boss, { search: ` ${mark.toUpperCase()} ` })).toEqual([second.id, first.id]);
    expect(await ids(boss, { search: first.email.slice(0, 20) })).toEqual([first.id]);
    expect(await ids(boss, { search: mark, show: "TENANT" })).toEqual([first.id]);
    // What somebody types is not a pattern.
    expect(await ids(boss, { search: `%${mark}` })).toEqual([]);
  });

  test("everyone who was stopped is on one list", async () => {
    const boss = await admin();
    const mark = Math.random().toString(36).slice(2, 10);
    const { id: tenantId } = await person("TENANT", mark);
    const { plumber } = await repair("reported");
    await db.user.update({ where: { id: plumber.id }, data: { name: mark } });
    expect(await ids(boss, { search: mark, show: "stopped" })).toEqual([]);
    await switchOff(boss, tenantId, "Insults");
    await suspendWorker(boss, plumber.id, "Complaints");
    const { rows } = await listPeople(boss, { search: mark, show: "stopped" });
    expect(rows).toHaveLength(2);
    expect(rows.find(({ id }) => id === tenantId)).toMatchObject({ isActive: false, workerStatus: null });
    expect(rows.find(({ id }) => id === plumber.id)).toMatchObject({ isActive: true, workerStatus: "SUSPENDED" });
  });

  test("twenty on a page", async () => {
    const boss = await admin();
    const mark = Math.random().toString(36).slice(2, 10);
    await db.user.createMany({ data: Array.from({ length: 21 }, (_, n) => ({ name: mark, email: `${mark}-${n}@example.test`, role: "TENANT" as const })) });
    const [one, two] = [await listPeople(boss, { search: mark }), await listPeople(boss, { search: mark, page: 2 })];
    expect([one.rows.length, one.hasMore, two.rows.length, two.hasMore]).toEqual([20, true, 1, false]);
    expect(new Set([...one.rows, ...two.rows].map(({ id }) => id)).size).toBe(21);
  });

  test("a person's page has their open requests, and what administrators decided about them", async () => {
    const boss = await admin();
    const { owner, tenant, plumber, request } = await repair("chosen");
    for (const { id } of [owner, tenant, plumber]) expect((await personDetails(boss, id))?.requests.map((row) => row.id)).toEqual([request.id]);
    await suspendWorker(boss, plumber.id, "Complaints");
    await switchOff(boss, plumber.id, "More complaints");
    await switchOn(boss, plumber.id);
    const page = await personDetails(boss, plumber.id);
    expect(page).toMatchObject({ name: "Plumber", email: plumber.email, role: "WORKER", isActive: true, worker: { status: "SUSPENDED" } });
    expect(page?.decisions.map(({ action, reason, author }) => [action, reason, author])).toEqual([
      ["ACCOUNT_SWITCHED_ON", null, "Admin"],
      ["ACCOUNT_SWITCHED_OFF", "More complaints", "Admin"],
      ["WORKER_SUSPENDED", "Complaints", "Admin"],
      ["PROFILE_APPROVED", null, "super_admin"],
    ]);
    expect(await personDetails(boss, "nobody")).toBeNull();
  });

  test("nobody can do anything to an administrator, or suspend someone who sent no profile", async () => {
    const boss = await admin();
    const fresh = await person("WORKER");
    expect((await personDetails(boss, boss.id))?.can).toEqual({ switchOff: false, switchOn: false, suspend: false, reinstate: false });
    expect((await personDetails(boss, fresh.id))?.can).toEqual({ switchOff: true, switchOn: false, suspend: false, reinstate: false });
    const { plumber } = await repair("reported");
    expect((await personDetails(boss, plumber.id))?.can).toEqual({ switchOff: true, switchOn: false, suspend: true, reinstate: false });
    await suspendWorker(boss, plumber.id, "Complaints");
    await switchOff(boss, plumber.id, "Complaints");
    expect((await personDetails(boss, plumber.id))?.can).toEqual({ switchOff: false, switchOn: true, suspend: false, reinstate: true });
  });
});

test("asking for offers and choosing someone else works while a worker is stopped", async () => {
  const boss = await admin();
  const { owner, plumber, category, request } = await repair("chosen");
  const second = await worker(category.id, "Second");
  await switchOff(boss, plumber.id, "Complaints");
  await takeBackJob(owner, request.id, "Gone");
  await openTender(owner, { requestId: request.id, mode: "INVITED", workerIds: [second.id], title: "Leak", brief: "Kitchen sink leak", deadline: days(3) });
  const tender = await db.procurement.findFirstOrThrow({ where: { requestId: request.id, state: "OPEN" } });
  await refused(changeTender(owner, tender.id, { workerIds: [plumber.id], openToAll: false, deadline: null }), "WORKER_NOT_AVAILABLE");
  await submitOffer(second, tender.id, offer());
  await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { procurementId: tender.id } })).id, 1);
  expect(await rowOf(owner, request.id)).toMatchObject({ step: "startWork", workerName: "Second" });
});
