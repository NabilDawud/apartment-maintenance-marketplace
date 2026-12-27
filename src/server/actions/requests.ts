"use server";

import { after } from "next/server";
import { DomainError } from "@/domain/errors";
import { limits } from "@/domain/limits";
import { parsePlace } from "@/domain/places";
import { formAction } from "@/server/form-action";
import * as photos from "@/server/services/photos";
import * as requests from "@/server/services/requests";
import * as work from "@/server/services/work";

/** Tenants choose one of their units, owners a unit or the shared parts of a building. */
export const createRequest = formAction(async (viewer, form) => {
  const where = form.choiceId("place");
  const problem = {
    categoryId: form.choiceId("categoryId"),
    title: form.line("title", limits.requestTitle),
    description: form.text("description", limits.description),
    urgency: form.checked("urgent") ? "URGENT" : "NORMAL",
  } as const;
  const place = viewer.role === "OWNER" ? parsePlace(where) : null;
  if (viewer.role === "OWNER" && !place) throw new DomainError("INVALID_CHOICE", "place");
  const files = form.files("photos");
  const request = await photos.withPhotos(viewer, files, (photoIds) =>
    place ? requests.reportAsOwner(viewer, { place, ...problem }, photoIds) : requests.createRequest(viewer, { tenancyId: where, ...problem }, photoIds),
  );
  if (files.length) after(photos.cleanUpPhotos);
  return { code: "requestSent", to: `/requests/${request.id}` };
});

export const addPhotos = formAction(async (viewer, form) => {
  await photos.addPhotos(viewer, form.id("requestId"), form.files("photos"));
  after(photos.cleanUpPhotos);
  return "photosAdded";
});

export const removePhoto = formAction(async (viewer, form) => {
  await photos.removePhoto(viewer, form.id("photoId"));
  return "photoRemoved";
});

export const cancelRequest = formAction(async (viewer, form) => {
  await requests.cancelRequest(viewer, form.id("requestId"), form.optional("reason", limits.reason));
  return "requestCancelled";
});

export const rejectRequest = formAction(async (viewer, form) => {
  await requests.rejectRequest(viewer, form.id("requestId"), form.text("reason", limits.reason));
  return "requestRejected";
});

export const closeRequest = formAction(async (viewer, form) => {
  await requests.closeRequest(viewer, form.id("requestId"));
  return "requestClosed";
});

export const addComment = formAction(async (viewer, form) => {
  const audience = viewer.role === "WORKER" || !form.checked("private") ? "JOB_PARTICIPANTS" : "TENANT_OWNER";
  await requests.addComment(viewer, form.id("requestId"), form.text("text", limits.comment), audience);
});

export const takeBackJob = formAction(async (viewer, form) => {
  await work.takeBackJob(viewer, form.id("requestId"), form.text("reason", limits.reason));
  return "jobTakenBack";
});

export const giveBackJob = formAction(async (viewer, form) => {
  const tenderId = await work.giveBackJob(viewer, form.id("requestId"), form.text("reason", limits.reason));
  return { code: "jobGivenBack", to: `/tenders/${tenderId}` };
});

export const startWork = formAction(async (viewer, form) => {
  await work.startWork(viewer, form.id("requestId"));
  return "workStarted";
});

export const finishWork = formAction(async (viewer, form) => {
  const checker = await work.finishWork(viewer, form.id("requestId"), form.optional("notes", limits.notes));
  return checker === "tenant" ? "workFinished" : "workFinishedOwner";
});

export const confirmWork = formAction(async (viewer, form) => {
  await work.confirmWork(viewer, form.id("requestId"));
  return "workConfirmed";
});

export const sendBackWork = formAction(async (viewer, form) => {
  await work.sendBackWork(viewer, form.id("requestId"), form.text("reason", limits.reason));
  return "workSentBack";
});

export const rateWorker = formAction(async (viewer, form) => {
  await work.rateWorker(viewer, form.id("requestId"), form.integer("rating", 1, 5), form.optional("comment", limits.reason));
  return "ratingSaved";
});
