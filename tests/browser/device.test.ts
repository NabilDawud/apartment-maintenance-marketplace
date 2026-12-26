import type { Page } from "playwright";
import { expect, inject, test, vi } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import type { Viewer } from "@/server/access";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { fakeBrowser, type Push } from "../integration/push-service";
import { person, repair } from "../integration/world";
import { loginOf, visit } from "./visit";

const appUrl = inject("appUrl");
const pushUrl = inject("pushUrl");
const switches = (page: Page, name: string = en.device.turnOn) => page.getByRole("button", { name, exact: true });

/**
 * Opens the app in a browser that can get notifications. The small browser of the tests has no line to Google and
 * refuses every notification, so the test gives it its addresses and answers the question for permission.
 */
async function open(viewer: Viewer, path = "/account", { locale = "en" as "ar" | "en", allow = true } = {}) {
  const browsers = Array.from({ length: 3 }, () => fakeBrowser(pushUrl));
  const page = await visit(viewer, path, { locale });
  await page.context().addInitScript(({ devices, answer }) => {
    Object.defineProperty(Notification, "permission", { get: () => localStorage.getItem("test-permission") ?? "default" });
    Notification.requestPermission = async () => (localStorage.setItem("test-permission", answer), answer);
    type Saved = (typeof devices)[number] & { key: number[] };
    const read = () => {
      const saved = JSON.parse(localStorage.getItem("test-subscription") ?? "null") as Saved | null;
      if (!saved) return null;
      const { endpoint, p256dh, auth, key } = saved;
      const unsubscribe = async () => (localStorage.removeItem("test-subscription"), true);
      return { endpoint, options: { applicationServerKey: Uint8Array.from(key).buffer }, toJSON: () => ({ endpoint, keys: { p256dh, auth } }), unsubscribe } as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = async () => read();
    PushManager.prototype.subscribe = async (options) => {
      const used = Number(localStorage.getItem("test-used") ?? 0);
      localStorage.setItem("test-used", String(used + 1));
      localStorage.setItem("test-subscription", JSON.stringify({ ...devices[used], key: [...(options!.applicationServerKey as Uint8Array)] }));
      return read()!;
    };
  }, { devices: browsers.map(({ device }) => device), answer: allow ? ("granted" as const) : ("denied" as const) });
  await page.reload();
  return { page, browsers };
}

const saved = (viewer: Viewer) => db.pushDevice.findMany({ where: { session: { userId: viewer.id } }, select: { endpoint: true, locale: true, sessionId: true } });
const subscribed = (page: Page) => page.evaluate(() => localStorage.getItem("test-subscription") !== null);

async function turnOn(page: Page) {
  await switches(page).click();
  await page.getByText(en.device.on).waitFor();
}

test.skipIf(!pushUrl)("a worker turns it on, and an invitation appears on the closed app and opens the job", async () => {
  const { owner, plumber, request } = await repair("reported");
  const { page, browsers } = await open(plumber, "/notifications");
  await page.getByRole("link", { name: en.device.link }).click();
  await page.waitForURL(/\/account#device$/);
  await turnOn(page);
  await page.getByText(en.success.deviceOn).waitFor();
  expect(await saved(plumber)).toMatchObject([{ endpoint: browsers[0].device.endpoint, locale: "en" }]);

  const asking = await visit(owner, `/requests/${request.id}`);
  await asking.getByLabel(en.tender.name).fill("Leak under a sink");
  await asking.getByRole("checkbox", { name: /Plumber/ }).check();
  await asking.getByRole("button", { name: en.tender.ask, exact: true }).click();
  const message = await vi.waitFor(async () => {
    const [found] = browsers[0].read((await (await fetch(pushUrl)).json()) as Push[]);
    expect(found).toBeDefined();
    return found;
  }, 10_000);
  const { id } = await db.procurement.findFirstOrThrow({ where: { requestId: request.id } });
  expect(message).toMatchObject({ title: en.notifications.text.tenderInvitationReceived, body: "Leak under a sink", url: `/en/tenders/${id}` });

  // Now the part of the browser maker: hand the message to the service worker, with the page of the app closed.
  const context = page.context();
  const [worker] = context.serviceWorkers();
  await worker.evaluate(() => {
    const scope = self as unknown as { shown: object[]; opened: string[]; registration: ServiceWorkerRegistration; clients: { openWindow: (url: string) => Promise<null> } };
    Object.assign(scope, { shown: [], opened: [] });
    scope.registration.showNotification = async (title, options) => void scope.shown.push({ title, ...options });
    scope.clients.openWindow = async (url) => (scope.opened.push(url), null);
  });
  const cdp = await context.newCDPSession(page);
  const registration = new Promise<string>((resolve) => cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => registrations[0] && resolve(registrations[0].registrationId)));
  await cdp.send("ServiceWorker.enable");
  await page.goto("about:blank");
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: appUrl, registrationId: await registration, data: JSON.stringify(message) });
  const shown = () => worker.evaluate(() => (self as unknown as { shown: { data: { url: string } }[] }).shown);
  await expect.poll(shown).toMatchObject([{ title: message.title, body: "Leak under a sink", lang: "en", dir: "ltr", icon: "/icon-192.png", badge: "/badge.png" }]);

  /** Presses a notification with this address, and gives back what opens. */
  const press = (url: string) =>
    worker.evaluate((address) => {
      const scope = self as unknown as { opened: string[]; dispatchEvent: (event: Event) => boolean; ExtendableEvent: typeof Event };
      const event = Object.assign(new scope.ExtendableEvent("notificationclick"), { notification: { close() {}, data: { url: address } } });
      scope.dispatchEvent(event);
      return scope.opened.pop();
    }, url);
  const [{ data }] = await shown();
  expect(await press("https://elsewhere.test/x")).toBe(appUrl);
  const opened = await press(data.url);
  expect(opened).toBe(`${appUrl}/en/tenders/${id}`);
  await page.goto(opened!);
  await page.getByRole("heading", { level: 1, name: "Leak under a sink" }).waitFor();
});

test("it can be turned off again, in Arabic too, and stays off", async () => {
  const owner = await person("OWNER");
  const { page } = await open(owner, "/account", { locale: "ar" });
  await switches(page, ar.device.turnOn).click();
  await page.getByText(ar.device.on).waitFor();
  expect(await saved(owner)).toMatchObject([{ locale: "ar" }]);
  await page.reload();
  await switches(page, ar.device.turnOff).click();
  await switches(page, ar.device.turnOn).waitFor();
  expect(await saved(owner)).toEqual([]);
  expect(await subscribed(page)).toBe(false);
  await page.reload();
  await switches(page, ar.device.turnOn).waitFor();
  expect(await saved(owner)).toEqual([]);
});

test("logging out ends it in the browser and on the server", async () => {
  const owner = await person("OWNER");
  const { page } = await open(owner);
  await turnOn(page);
  await page.getByRole("button", { name: en.nav.logOut }).first().click();
  await page.waitForURL(`${appUrl}/en`);
  expect(await subscribed(page)).toBe(false);
  expect(await saved(owner)).toEqual([]);
});

test("after a new login of the same person it goes on by itself, in the language they use now", async () => {
  const owner = await person("OWNER");
  const { page, browsers } = await open(owner);
  await turnOn(page);
  await db.session.deleteMany({ where: { userId: owner.id } });
  await page.context().addCookies(await loginOf(owner));
  await page.goto(`${appUrl}/ar/dashboard`);
  await expect.poll(() => saved(owner)).toMatchObject([{ endpoint: browsers[0].device.endpoint, locale: "ar" }]);
  await page.goto(`${appUrl}/en/account`);
  await page.getByText(en.device.on).waitFor();
});

test("when somebody else logs in, it stops for the person before", async () => {
  const [mona, lina] = [await person("OWNER", "Mona"), await person("OWNER", "Lina")];
  const { page } = await open(mona);
  await turnOn(page);
  await page.context().addCookies(await loginOf(lina));
  await page.goto(`${appUrl}/en/dashboard`);
  await expect.poll(() => subscribed(page)).toBe(false);
  await page.goto(`${appUrl}/en/account`);
  await switches(page).waitFor();
  expect(await saved(lina)).toEqual([]);
});

test("a new password keeps it on here", async () => {
  const owner = await person("OWNER");
  const password = "correct horse battery";
  const { password: hashing, internalAdapter } = await auth.$context;
  await internalAdapter.createAccount({ userId: owner.id, accountId: owner.id, providerId: "credential", password: await hashing.hash(password) });
  const { page } = await open(owner);
  await turnOn(page);
  const [before] = await saved(owner);
  await page.getByLabel(en.account.currentPassword).fill(password);
  await page.getByLabel(en.account.newPassword).fill(`${password} 2`);
  await page.getByRole("button", { name: en.account.changePassword }).click();
  await page.getByText(en.success.passwordChanged).waitFor();
  await expect.poll(async () => (await saved(owner)).filter(({ sessionId }) => sessionId !== before.sessionId).length).toBe(1);
  await page.getByText(en.device.on).waitFor();
});

test("when the browser blocks it, the page says where to change that", async () => {
  const owner = await person("OWNER");
  const { page } = await open(owner, "/account", { allow: false });
  await switches(page).click();
  await page.getByText(en.device.blocked).waitFor();
  expect(await saved(owner)).toEqual([]);

  // They allow it in the settings of the browser and come back.
  await page.evaluate(() => {
    localStorage.setItem("test-permission", "granted");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await switches(page).waitFor();
});

test("a browser that can't do it says so, and administrators are not offered it", async () => {
  const { page } = await open(await person("OWNER"));
  await page.context().addInitScript(() => void delete (window as { PushManager?: unknown }).PushManager);
  await page.reload();
  await page.getByText(en.device.impossible).waitFor();

  const admin = await visit(await person("SUPER_ADMIN"), "/account");
  await admin.getByRole("heading", { name: en.account.password }).waitFor();
  expect(await admin.getByText(en.device.title).count()).toBe(0);
  await admin.goto(`${appUrl}/en/notifications`);
  await admin.getByRole("heading", { level: 1 }).waitFor();
  expect(await admin.getByRole("link", { name: en.device.link }).count()).toBe(0);
});

/** Reloads the page as an iPhone would show it: in Safari, or as an app on the home screen. */
async function onIPhone(page: Page, { standalone, canPush }: { standalone: boolean; canPush: boolean }) {
  await page.context().addInitScript((phone) => {
    Object.defineProperty(navigator, "standalone", { value: phone.standalone });
    if (!phone.canPush) delete (window as { PushManager?: unknown }).PushManager;
  }, { standalone, canPush });
  await page.reload();
}

test("on an iPhone, the page explains the way to the home screen", async () => {
  for (const [locale, { device }] of [["en", en], ["ar", ar]] as const) {
    const { page } = await open(await person("OWNER"), "/account", { locale });
    await onIPhone(page, { standalone: false, canPush: false });
    await page.getByText(device.homeScreen).waitFor();
    const steps = page.locator("#device li");
    expect(await steps.allInnerTexts()).toEqual([device.share, device.add, device.open]);
    expect(await switches(page, device.turnOn).count()).toBe(0);
    expect(await page.getByText(device.impossible).count()).toBe(0);
  }
});

test("in the app on the home screen of an iPhone, it can be turned on", async () => {
  const owner = await person("OWNER");
  const { page } = await open(owner);
  await onIPhone(page, { standalone: true, canPush: true });
  await turnOn(page);
  expect(await saved(owner)).toHaveLength(1);

  // When it is blocked there, the way leads through the settings of the iPhone, not of a browser.
  await page.evaluate(() => localStorage.setItem("test-permission", "denied"));
  await page.reload();
  await page.getByText(en.device.blockedApp).waitFor();
});

test("an iPhone that is too old says so", async () => {
  const { page } = await open(await person("OWNER"));
  await onIPhone(page, { standalone: true, canPush: false });
  await page.getByText(en.device.old).waitFor();
});

test("when the browser refuses in the middle, a message says so and nothing is saved", async () => {
  const owner = await person("OWNER");
  const { page } = await open(owner);
  await page.evaluate(() => {
    PushManager.prototype.subscribe = async () => {
      throw new DOMException("Registration failed", "AbortError");
    };
  });
  await switches(page).click();
  await page.getByRole("alert").getByText(en.device.failed).waitFor();
  expect(await saved(owner)).toEqual([]);
});
