"use server";

import { limits } from "@/domain/limits";
import { formAction } from "@/server/form-action";
import * as people from "@/server/services/people";
import * as photos from "@/server/services/photos";

export const suspendWorker = formAction(async (viewer, form) => {
  await people.suspendWorker(viewer, form.id("personId"), form.text("reason", limits.reason));
  return "workerSuspended";
});

export const reinstateWorker = formAction(async (viewer, form) => {
  await people.reinstateWorker(viewer, form.id("personId"));
  return "workerReinstated";
});

export const switchOff = formAction(async (viewer, form) => {
  await people.switchOff(viewer, form.id("personId"), form.text("reason", limits.reason));
  return "accountSwitchedOff";
});

export const switchOn = formAction(async (viewer, form) => {
  await people.switchOn(viewer, form.id("personId"));
  return "accountSwitchedOn";
});

export const hideComment = formAction(async (viewer, form) => {
  await people.hideComment(viewer, form.id("commentId"), form.text("reason", limits.reason));
  return "commentHidden";
});

export const showComment = formAction(async (viewer, form) => {
  await people.showComment(viewer, form.id("commentId"));
  return "commentShown";
});

export const hideRating = formAction(async (viewer, form) => {
  await people.hideRating(viewer, form.choice("by", ["tenant", "owner"]), form.id("ratingId"), form.text("reason", limits.reason));
  return "ratingHidden";
});

export const showRating = formAction(async (viewer, form) => {
  await people.showRating(viewer, form.choice("by", ["tenant", "owner"]), form.id("ratingId"));
  return "ratingShown";
});

export const takePhotoDown = formAction(async (viewer, form) => {
  await photos.takePhotoDown(viewer, form.id("photoId"), form.text("reason", limits.reason));
  return "photoRemoved";
});
