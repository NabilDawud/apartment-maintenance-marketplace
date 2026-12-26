"use server";

import { MAX_NAME } from "@/domain/account";
import { limits } from "@/domain/limits";
import { DomainError } from "@/domain/errors";
import { formAction } from "@/server/form-action";
import { renameAccount } from "@/server/services/account";
import * as devices from "@/server/services/devices";
import * as notifications from "@/server/services/notifications";
import * as workers from "@/server/services/workers";
import { getLogin } from "@/server/session";

export const saveName = formAction(async (viewer, form) => {
  await renameAccount(viewer, form.line("name", MAX_NAME));
  return "saved";
});

export const openNotification = formAction(async (viewer, form) => ({ to: await notifications.openNotification(viewer, form.id("notificationId")) }));

export const markAllRead = formAction(async (viewer) => {
  await notifications.markAllRead(viewer);
  return "allRead";
});

async function loginId() {
  const login = await getLogin();
  if (!login) throw new DomainError("SIGNED_OUT");
  return login.id;
}

/** `isBack` is a device that was on before, under an earlier login of the same person. It is not announced again. */
export const turnDeviceOn = formAction(async (_viewer, form) => {
  await devices.saveDevice(await loginId(), {
    endpoint: form.text("endpoint", 1000),
    p256dh: form.text("p256dh", 100),
    auth: form.text("auth", 50),
    locale: form.choice("locale", ["ar", "en"]),
  });
  if (!form.checked("isBack")) return "deviceOn";
});

export const turnDeviceOff = formAction(async () => {
  await devices.removeDevice(await loginId());
  return "deviceOff";
});

export const submitProfile = formAction(async (viewer, form) => {
  const result = await workers.submitProfile(viewer, {
    categoryIds: form.someIds("categoryIds"),
    areaIds: form.someIds("areaIds"),
    yearsOfExperience: form.integer("yearsOfExperience", 0, 60),
    bio: form.optional("bio", limits.bio),
  });
  return ({ sent: "profileSent", areas: "areasSaved", unchanged: "profileUnchanged" } as const)[result];
});

export const reviewProfile = formAction(async (viewer, form) => {
  const decision = form.choice("decision", ["APPROVED", "CHANGES_REQUESTED", "REJECTED"]);
  await workers.reviewProfile(viewer, form.id("workerId"), form.integer("revision", 1, 1_000_000), decision, form.optional("reason", limits.reason));
  return ({ APPROVED: "profileApproved", CHANGES_REQUESTED: "profileReturned", REJECTED: "profileRejected" } as const)[decision];
});
