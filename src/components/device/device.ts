import { idle, type ActionState } from "@/domain/results";
import { turnDeviceOff, turnDeviceOn } from "@/server/actions/account";

/** Who turned notifications on in this browser, and how the server knows it. Kept in the browser itself. */
type Mark = { person: string; login: string; locale: string; endpoint: string };
export type Me = Omit<Mark, "endpoint">;

const NAME = "device";

function readMark(): Mark | null {
  try {
    return JSON.parse(localStorage.getItem(NAME) ?? "null");
  } catch {
    return null;
  }
}

function writeMark(mark: Mark | null) {
  try {
    if (mark) localStorage.setItem(NAME, JSON.stringify(mark));
    else localStorage.removeItem(NAME);
  } catch {
    // The browser keeps nothing. Then notifications have to be turned on again after the next login.
  }
}

const isPossible = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const subscriptionHere = async () => (isPossible() ? ((await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription()) ?? null) : null);

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (letter) => letter.charCodeAt(0));

/** `homeScreen`: an iPhone or iPad, where only an app on the home screen can do it. `old`: it is there, but the system is too old. */
export type DeviceState = "on" | "off" | "blocked" | "blockedApp" | "impossible" | "homeScreen" | "old";

/** On iPhones and iPads: whether the app was opened from the home screen. Null on everything else. */
function isOnHomeScreen() {
  const { standalone, userAgent } = navigator as Navigator & { standalone?: boolean };
  // Every browser there has the same limits. Only Safari surely says how it was opened.
  return standalone ?? (/iPhone|iPad/.test(userAgent) ? false : null);
}

/** Why it does not work here. */
export function obstacle(): DeviceState | null {
  const home = isOnHomeScreen();
  if (!isPossible()) return home === null ? "impossible" : home ? "old" : "homeScreen";
  // An app on the home screen has its own place in the settings of the iPhone.
  return Notification.permission === "denied" ? (home ? "blockedApp" : "blocked") : null;
}

/** `saved` is the address that the server has for this login. */
export async function deviceState(publicKey: string, saved: string | null): Promise<DeviceState> {
  const problem = obstacle();
  if (problem) return problem;
  const subscription = await subscriptionHere();
  // After this installation got new keys, the old address no longer works.
  const key = String(new Uint8Array(subscription?.options.applicationServerKey ?? new ArrayBuffer()));
  return subscription && subscription.endpoint === saved && Notification.permission === "granted" && key === String(bytes(publicKey)) ? "on" : "off";
}

async function save(subscription: PushSubscription, me: Me, isBack: boolean): Promise<ActionState> {
  const { endpoint, keys } = subscription.toJSON();
  const data = new FormData();
  for (const [name, value] of Object.entries({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth, locale: me.locale })) data.set(name, value ?? "");
  if (isBack) data.set("isBack", "on");
  const result = await turnDeviceOn(idle, data);
  if (result.status === "success") writeMark({ person: me.person, login: me.login, locale: me.locale, endpoint: subscription.endpoint });
  return result;
}

/** A browser that never did this before needs up to half a minute to get its address. Without a line to its maker it waits forever. */
const tooLong = () => new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The browser got no address")), 60_000));

/** Asks the browser for permission, and tells the server where to send. Null when the person said no, or not now. */
export async function turnOn(publicKey: string, me: Me) {
  if ((await Notification.requestPermission()) !== "granted") return null;
  const registration = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  // Always a new address. An old one may belong to somebody who used this browser before.
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  const subscription = await Promise.race([registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) }), tooLong()]);
  const result = await save(subscription, me, false);
  if (result.status !== "success") await subscription.unsubscribe();
  return result;
}

/** This browser shows nothing any more, whatever the server does. */
export async function forgetDevice() {
  writeMark(null);
  await (await subscriptionHere())?.unsubscribe();
}

export async function turnOff() {
  await forgetDevice();
  return turnDeviceOff(idle, new FormData());
}

/**
 * Keeps notifications on after the same person logged in again, for example after 30 days or with a new password.
 * For somebody else they stop: the browser of one person must not show what belongs to another.
 */
export async function keepDevice(me: Me) {
  const mark = readMark();
  if (!mark) return;
  if (mark.person !== me.person) return forgetDevice();
  const subscription = await subscriptionHere();
  if (!subscription) return writeMark(null);
  if (mark.login !== me.login || mark.locale !== me.locale || mark.endpoint !== subscription.endpoint) await save(subscription, me, true);
}
