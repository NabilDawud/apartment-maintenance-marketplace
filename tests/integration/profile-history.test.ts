import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { db } from "@/server/db";
import { personDetails } from "@/server/queries/people";
import { pendingProfiles } from "@/server/queries/workers";
import { reinstateWorker, suspendWorker } from "@/server/services/people";
import { reviewProfile, submitProfile } from "@/server/services/workers";
import { person, refused, region, trade, worker } from "./world";

const admin = () => person("SUPER_ADMIN", "Admin");
const historyOf = async (boss: Awaited<ReturnType<typeof admin>>, id: string) => (await personDetails(boss, id))!.decisions.map(({ action, reason, author }) => [action, reason, author]);

test("every decision about a profile is in the history of the person, with its author, date and reason", async () => {
  const boss = await admin();
  const { id: categoryId } = await trade();
  const applicant = await worker(categoryId, "Applicant", false);
  const profile = { bio: "Ten years of plumbing", yearsOfExperience: 10, categoryIds: [categoryId], areaIds: [await region()] };
  await reviewProfile(boss, applicant.id, 1, "CHANGES_REQUESTED", "Which licence?");
  await submitProfile(applicant, profile);
  await reviewProfile(boss, applicant.id, 2, "REJECTED", "No licence");
  await submitProfile(applicant, { ...profile, bio: "Licence 12" });
  await reviewProfile(boss, applicant.id, 3, "APPROVED", null);
  // A decision that does not count leaves no trace.
  await refused(reviewProfile(boss, applicant.id, 3, "REJECTED", "Again"), "PROFILE_CHANGED");
  expect(await historyOf(boss, applicant.id)).toEqual([
    ["PROFILE_APPROVED", null, "Admin"],
    ["PROFILE_REJECTED", "No licence", "Admin"],
    ["PROFILE_RETURNED", "Which licence?", "Admin"],
  ]);
  const [latest] = (await personDetails(boss, applicant.id))!.decisions;
  expect(Math.abs(latest.at.getTime() - Date.now())).toBeLessThan(60_000);
});

test("the review shows what was approved before, only where it differs", async () => {
  const boss = await admin();
  const [plumbing, painting] = [await trade(), await trade()];
  const viewer = await worker(plumbing.id, "Changes a lot");
  const here = await region();
  const saved = { bio: "Ten years of plumbing" as string | null, yearsOfExperience: 10, categoryIds: [plumbing.id], areaIds: [here] };
  const waiting = async (id = viewer.id) => (await pendingProfiles(boss)).find((profile) => profile.id === id);

  await submitProfile(viewer, { ...saved, yearsOfExperience: 12 });
  expect(await waiting()).toMatchObject({ years: 12, approvedBefore: true, before: { categories: null, years: 10, bio: null } });
  // Another change while it waits is still compared with the approved version. Areas need no check, so they don't count.
  await submitProfile(viewer, { bio: null, yearsOfExperience: 10, categoryIds: [plumbing.id, painting.id], areaIds: [here, await region("ELSEWHERE")] });
  expect((await waiting())?.before).toEqual({ categories: [{ id: plumbing.id, nameAr: plumbing.nameAr, nameEn: plumbing.nameEn }], years: null, bio: "Ten years of plumbing" });
  // A trade that was switched off meanwhile still has its name.
  await submitProfile(viewer, { ...saved, categoryIds: [painting.id] });
  await db.serviceCategory.update({ where: { id: plumbing.id }, data: { isActive: false } });
  expect((await waiting())?.before?.categories).toMatchObject([{ id: plumbing.id }]);

  // After the next approval, that version is the one to compare with.
  const { revision } = (await waiting())!;
  await reviewProfile(boss, viewer.id, revision, "APPROVED", null);
  await submitProfile(viewer, { ...saved, categoryIds: [painting.id], bio: "Paints too" });
  expect((await waiting())?.before).toEqual({ categories: null, years: null, bio: "Ten years of plumbing" });
  await submitProfile(viewer, { ...saved, categoryIds: [painting.id] });
  expect((await waiting())?.before).toEqual({ categories: null, years: null, bio: null });

  // Nothing to compare: the approved version was never saved, or there is none.
  await db.workerSubmission.updateMany({ where: { workerId: viewer.id }, data: { snapshotData: { old: true } } });
  expect(await waiting()).toMatchObject({ approvedBefore: true, before: null });
  const fresh = await worker(painting.id, "New", false);
  expect(await waiting(fresh.id)).toMatchObject({ approvedBefore: false, before: null });
});

test("the last decisions from before this was saved get into the history once, but a lifted suspension is no approval", async () => {
  const steps = readFileSync("prisma/migrations/20261228000000_profile_decisions/migration.sql", "utf8");
  const run = () => db.$executeRawUnsafe(steps);
  const boss = await admin();
  const { id: categoryId } = await trade();
  const [approved, returned, back, waiting] = [await worker(categoryId, "Approved", false), await worker(categoryId, "Returned", false), await worker(categoryId, "Back"), await worker(categoryId, "Waiting", false)];
  await reviewProfile(boss, approved.id, 1, "APPROVED", null);
  await reviewProfile(boss, returned.id, 1, "CHANGES_REQUESTED", "Which licence?");
  await suspendWorker(boss, back.id, "Complaints");
  await reinstateWorker(boss, back.id);
  await db.auditEvent.deleteMany({ where: { resourceId: { in: [approved.id, returned.id, back.id] }, action: { startsWith: "PROFILE_" } } });
  await run();
  await run();
  expect(await historyOf(boss, approved.id)).toEqual([["PROFILE_APPROVED", null, "Admin"]]);
  expect(await historyOf(boss, returned.id)).toEqual([["PROFILE_RETURNED", "Which licence?", "Admin"]]);
  expect((await historyOf(boss, back.id)).map(([action]) => action)).toEqual(["WORKER_REINSTATED", "WORKER_SUSPENDED"]);
  expect(await historyOf(boss, waiting.id)).toEqual([]);
  const { decisionTime } = await db.workerProfile.findUniqueOrThrow({ where: { id: approved.id } });
  expect((await personDetails(boss, approved.id))!.decisions[0].at).toEqual(decisionTime);
});
