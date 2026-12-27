"use server";

import { limits } from "@/domain/limits";
import { formAction } from "@/server/form-action";
import * as offers from "@/server/services/offers";
import * as tenders from "@/server/services/tenders";

export const openTender = formAction(async (viewer, form) => {
  const mode = form.choice("mode", ["INVITED", "PUBLIC"]);
  await tenders.openTender(viewer, {
    requestId: form.id("requestId"),
    mode,
    workerIds: mode === "INVITED" ? form.someIds("workerIds") : [],
    title: form.line("title", limits.requestTitle),
    brief: form.text("brief", limits.brief),
    deadline: form.optionalDate("deadline"),
    photoIds: form.ids("photoIds"),
  });
  return "tenderOpened";
});

export const changeTender = formAction(async (viewer, form) => {
  const isChanged = await tenders.changeTender(viewer, form.id("tenderId"), {
    workerIds: form.ids("workerIds"),
    openToAll: form.checked("openToAll"),
    deadline: form.optionalDate("deadline"),
  });
  return isChanged ? "saved" : "unchanged";
});

export const closeTender = formAction(async (viewer, form) => {
  await tenders.closeTender(viewer, form.id("tenderId"));
  return "tenderClosed";
});

export const awardOffer = formAction(async (viewer, form) => {
  await tenders.awardOffer(viewer, form.id("offerId"), form.integer("version", 1, 1_000_000));
  return "workerChosen";
});

export const submitOffer = formAction(async (viewer, form) => {
  await offers.submitOffer(viewer, form.id("tenderId"), {
    totalAgorot: form.price("total"),
    scope: form.text("scope", limits.scope),
    assumptions: form.optional("assumptions", limits.scope),
    duration: form.optionalLine("duration", limits.duration),
    proposedDate: form.optionalDate("proposedDate"),
    validUntil: form.date("validUntil"),
  });
  return "offerSent";
});

export const withdrawOffer = formAction(async (viewer, form) => {
  await offers.withdrawOffer(viewer, form.id("tenderId"));
  return "offerWithdrawn";
});

export const declineTender = formAction(async (viewer, form) => {
  await offers.declineTender(viewer, form.id("tenderId"));
  return { code: "tenderDeclined", to: "/tenders" };
});

export const sendOfferMessage = formAction(async (viewer, form) => {
  await offers.sendOfferMessage(viewer, form.id("offerId"), form.text("message", limits.comment));
});
