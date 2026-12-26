import type { NotificationKey, NotificationParams } from "./notifications";

/**
 * Notifications that also go to phones and computers while the app is closed. Only what somebody waits for,
 * or what cannot wait: with too many, people switch all of them off.
 */
const pushed: NotificationKey[] = ["tenderInvitationReceived", "workerOfferSubmitted", "workOrderAwarded", "workerAssigned", "workCompletionReady"];

export const isPushed = (key: NotificationKey, params: NotificationParams) => pushed.includes(key) || (key === "maintenanceRequestCreated" && params.isUrgent === true);

/**
 * The services of Google (also for Samsung, Opera and others; the second name is for Chrome Beta and Brave), Mozilla,
 * Microsoft and Apple. A dot in front allows names below it. See https://github.com/pushpad/known-push-services.
 */
const services = ["fcm.googleapis.com", "jmt17.google.com", "updates.push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"];

/**
 * The browser tells us where to send its messages. We only write to the services of the browser makers,
 * so that nobody can make our server call other addresses. `extra` is the stand-in that tests use.
 */
export function isPushService(address: string, extra = process.env.PUSH_TEST_ORIGIN) {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, port, username, password, origin } = new URL(address);
  if (extra && origin === extra) return true;
  if (protocol !== "https:" || port || username || password) return false;
  return services.some((service) => (service.startsWith(".") ? hostname.endsWith(service) : hostname === service));
}
