"use server";

import { MAX_NAME } from "@/domain/account";
import { limits } from "@/domain/limits";
import { formAction } from "@/server/form-action";
import { renameAccount } from "@/server/services/account";
import * as notifications from "@/server/services/notifications";
import * as workers from "@/server/services/workers";

export const saveName = formAction(async (viewer, form) => {
  await renameAccount(viewer, form.text("name", MAX_NAME));
  return "saved";
});

export const openNotification = formAction(async (viewer, form) => ({ to: await notifications.openNotification(viewer, form.id("notificationId")) }));

export const markAllRead = formAction(async (viewer) => {
  await notifications.markAllRead(viewer);
  return "allRead";
});

export const submitProfile = formAction(async (viewer, form) => {
  const sent = await workers.submitProfile(viewer, {
    categoryIds: form.someIds("categoryIds"),
    areaIds: form.someIds("areaIds"),
    yearsOfExperience: form.integer("yearsOfExperience", 0, 60),
    bio: form.optional("bio", limits.bio),
  });
  return sent ? "profileSent" : "profileUnchanged";
});

export const reviewProfile = formAction(async (viewer, form) => {
  const decision = form.choice("decision", ["APPROVED", "CHANGES_REQUESTED", "REJECTED"]);
  await workers.reviewProfile(viewer, form.id("workerId"), form.integer("revision", 1, 1_000_000), decision, form.optional("reason", limits.reason));
  return ({ APPROVED: "profileApproved", CHANGES_REQUESTED: "profileReturned", REJECTED: "profileRejected" } as const)[decision];
});
