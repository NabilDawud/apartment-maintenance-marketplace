import { expect, test } from "vitest";
import { notificationKeys } from "@/domain/notifications";
import { isPushed, isPushService } from "@/domain/push";

test.each([
  "https://fcm.googleapis.com/fcm/send/abc:def",
  "https://fcm.googleapis.com/wp/abc:def",
  "https://jmt17.google.com/fcm/send/abc:def",
  "https://updates.push.services.mozilla.com/wpush/v2/abc",
  "https://wns2-by3p.notify.windows.com/w/?token=abc%3d",
  "https://web.push.apple.com/abc",
])("%s belongs to the maker of a browser", (address) => expect(isPushService(address)).toBe(true));

test.each([
  "",
  "abc",
  "http://fcm.googleapis.com/fcm/send/abc",
  "https://fcm.googleapis.com:8443/abc",
  "https://someone@fcm.googleapis.com/abc",
  "https://fcm.googleapis.com@elsewhere.test/abc",
  "https://fcm.googleapis.com.elsewhere.test/abc",
  "https://elsewhere.test/#.push.apple.com",
  "https://elsewhere.test?.push.apple.com",
  "https://elsewhere.test\\.push.apple.com",
  "https://evilnotify.windows.com/abc",
  "https://storage.googleapis.com/abc",
  "https://google.com/abc",
  "https://jmt17.google.com.elsewhere.test/abc",
  "https://127.0.0.1/abc",
  "https://localhost/abc",
  "http://169.254.169.254/latest/meta-data",
])("%s is an address our server never writes to", (address) => expect(isPushService(address)).toBe(false));

test("only what somebody waits for goes to devices, and of the reports only the urgent ones", () => {
  const always = notificationKeys.filter((key) => isPushed(key, {}));
  expect(always).toEqual(["tenderInvitationReceived", "workerOfferSubmitted", "workOrderAwarded", "workerAssigned", "workCompletionReady"]);
  expect(notificationKeys.filter((key) => isPushed(key, { isUrgent: true }) && !always.includes(key))).toEqual(["maintenanceRequestCreated"]);
});
