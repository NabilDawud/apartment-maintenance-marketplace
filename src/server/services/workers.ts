import type { ProfileStatus } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import { assertRole, type Tx, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { notify, recordDecision } from "@/server/events";

export type ProfileInput = { bio: string | null; yearsOfExperience: number; categoryIds: string[]; areaIds: string[] };

type Switch = { isActive: boolean };
type SavedProfile = { status: ProfileStatus; bio: string | null; categories: { categoryId: string; yearsOfExperience: number; category: Switch }[]; serviceAreas: { areaId: string; area: Switch }[] };

const same = (before: string[], after: string[]) => before.length === after.length && before.every((id) => after.includes(id));

/** Nothing new for an administrator to read, while the profile is approved or already waiting for one. The form shows only trades that are switched on. */
function isChecked(saved: SavedProfile, input: ProfileInput) {
  return (
    (saved.status === "APPROVED" || saved.status === "PENDING_REVIEW") &&
    (saved.bio ?? "").replace(/\r\n/g, "\n").trim() === (input.bio ?? "") &&
    Math.max(0, ...saved.categories.map((item) => item.yearsOfExperience)) === input.yearsOfExperience &&
    same(saved.categories.filter((item) => item.category.isActive).map((item) => item.categoryId), input.categoryIds)
  );
}

/** Before a profile is read in order to change it: whoever comes second waits, and then reads what the first one saved. */
export const lockProfile = (tx: Tx, workerId: string) => tx.$queryRaw`SELECT 1 FROM "WorkerProfile" WHERE "id" = ${workerId} FOR NO KEY UPDATE`;

/** Before a worker gets a job: until that is saved, nobody can suspend them or switch their account off. */
export const holdWorker = (tx: Tx, workerId: string) =>
  tx.$queryRaw`SELECT 1 FROM "WorkerProfile" JOIN "User" USING ("id") WHERE "id" = ${workerId} FOR SHARE`;

/** Tells every administrator that a profile waits for review. `eventId` names what made it wait. */
export async function askForReview(tx: Tx, workerName: string, eventId: string) {
  const admins = await tx.user.findMany({ where: { role: "SUPER_ADMIN", isActive: true }, select: { id: true } });
  await notify(tx, admins.map((admin) => admin.id), "workerProfileSubmitted", eventId, { actorName: workerName });
}

/**
 * A changed profile goes to review. Until it is approved again, the worker cannot send offers.
 * Where somebody works is no skill to check: when only the areas change, they count at once and everything else stays as it is.
 */
export async function submitProfile(viewer: Viewer, input: ProfileInput): Promise<"sent" | "areas" | "unchanged"> {
  assertRole(viewer, "WORKER");
  return db.$transaction(async (tx) => {
    await lockProfile(tx, viewer.id);
    const [categories, areas, current] = await Promise.all([
      tx.serviceCategory.findMany({ where: { id: { in: input.categoryIds }, isActive: true }, select: { id: true, code: true } }),
      tx.serviceArea.findMany({ where: { id: { in: input.areaIds }, isActive: true }, select: { id: true, code: true } }),
      tx.workerProfile.findUnique({ where: { id: viewer.id }, select: { currentRevision: true, status: true, bio: true, categories: { include: { category: true } }, serviceAreas: { include: { area: true } } } }),
    ]);
    if (categories.length !== input.categoryIds.length) throw new DomainError("INVALID_CHOICE", "categoryIds");
    if (areas.length !== input.areaIds.length) throw new DomainError("INVALID_CHOICE", "areaIds");
    if (current?.status === "SUSPENDED") throw new DomainError("NOT_ALLOWED");
    const places = areas.map(({ id }) => ({ areaId: id }));
    if (current && isChecked(current, input)) {
      if (same(current.serviceAreas.filter((item) => item.area.isActive).map((item) => item.areaId), input.areaIds)) return "unchanged";
      await tx.workerProfile.update({ where: { id: viewer.id }, data: { serviceAreas: { deleteMany: {}, create: places } } });
      return "areas";
    }
    const revision = (current?.currentRevision ?? 0) + 1;
    const data = {
      bio: input.bio,
      currentRevision: revision,
      submittedRevision: revision,
      submittedAt: new Date(),
      status: "PENDING_REVIEW" as const,
      // It was about the version before this one.
      decisionReason: null,
    };
    const trades = categories.map(({ id }) => ({ categoryId: id, yearsOfExperience: input.yearsOfExperience }));
    await tx.workerProfile.upsert({
      where: { id: viewer.id },
      create: { id: viewer.id, ...data, categories: { create: trades }, serviceAreas: { create: places } },
      update: { ...data, categories: { deleteMany: {}, create: trades }, serviceAreas: { deleteMany: {}, create: places } },
    });
    await tx.workerSubmission.create({
      data: {
        workerId: viewer.id,
        revision,
        status: "PENDING_REVIEW",
        snapshotData: { bio: input.bio, yearsOfExperience: input.yearsOfExperience, categories, areas },
      },
    });
    await askForReview(tx, viewer.name, `${viewer.id}:${revision}`);
    return "sent";
  });
}

export type ReviewDecision = Extract<ProfileStatus, "APPROVED" | "CHANGES_REQUESTED" | "REJECTED">;

/** Decides on the version the administrator was reading. A newer one has to be read first. */
export async function reviewProfile(viewer: Viewer, workerId: string, revision: number, decision: ReviewDecision, reason: string | null) {
  assertRole(viewer, "SUPER_ADMIN");
  if (decision !== "APPROVED" && !reason) throw new DomainError("REASON_REQUIRED", "reason");
  const now = new Date();
  await db.$transaction(async (tx) => {
    const { count } = await tx.workerProfile.updateMany({
      where: { id: workerId, status: "PENDING_REVIEW", submittedRevision: revision },
      data: {
        status: decision,
        ...(decision === "APPROVED" ? { approvedRevision: revision } : {}),
        decisionTime: now,
        decisionReason: reason,
        reviewedById: viewer.id,
      },
    });
    if (!count) throw new DomainError("PROFILE_CHANGED");
    await tx.workerSubmission.updateMany({ where: { workerId, revision }, data: { status: decision, reviewResult: reason } });
    await recordDecision(tx, viewer.id, workerId, ({ APPROVED: "PROFILE_APPROVED", CHANGES_REQUESTED: "PROFILE_RETURNED", REJECTED: "PROFILE_REJECTED" } as const)[decision], reason);
    // With the time: after a suspension, the same version can be decided again.
    await notify(tx, workerId, "workerProfileReviewed", `${workerId}:${revision}:${now.toISOString()}`, { decision });
  });
}
