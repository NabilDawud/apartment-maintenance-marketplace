import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Viewer } from "@/server/access";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { notify } from "@/server/events";
import { withNews } from "@/server/news";
import { sendPushes } from "@/server/push";
import { saveDevice } from "@/server/services/devices";
import { submitOffer } from "@/server/services/offers";
import { switchOff } from "@/server/services/people";
import { createRequest } from "@/server/services/requests";
import { awardOffer, openTender } from "@/server/services/tenders";
import { finishWork } from "@/server/services/work";
import { fakeBrowser, openPushService } from "./push-service";
import { days, home, offer, person, repair, trade } from "./world";

const later = vi.hoisted(() => [] as (() => Promise<void>)[]);
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (work: () => Promise<void>) => void later.push(work) }));

let service: Awaited<ReturnType<typeof openPushService>>;
beforeAll(async () => {
  service = await openPushService();
  vi.stubEnv("PUSH_TEST_ORIGIN", service.url);
});
afterAll(() => {
  vi.unstubAllEnvs();
  service.close();
});
beforeEach(() => void later.splice(0));

const logIn = (viewer: Viewer, expiresAt = days(30)) => db.session.create({ data: { userId: viewer.id, token: randomUUID(), expiresAt } });

/** A browser where this person turned notifications on. */
async function browserOf(viewer: Viewer, { locale = "en" as "ar" | "en", folder = "browser", expiresAt = days(30) } = {}) {
  const session = await logIn(viewer, expiresAt);
  const browser = fakeBrowser(service.url, folder);
  await saveDevice(session.id, { ...browser.device, locale });
  return { ...browser, session, messages: () => browser.read(service.pushes) };
}

/** Does something the way an action does it, with everything that follows the answer. */
async function act<T>(action: () => Promise<T>) {
  const result = await withNews(action);
  for (const work of later.splice(0)) await work();
  return result;
}
const tell = (viewer: Viewer, event: string = randomUUID()) => act(() => notify(db, viewer.id, "workerOfferSubmitted", event, { requestId: "r1", requestTitle: "Leak", actorName: "Plumber Sami" }));

test("an urgent report reaches the owner in the language of each device, without names", async () => {
  const { owner, tenant, tenancy } = await home();
  const [phone, computer] = [await browserOf(owner, { locale: "ar" }), await browserOf(owner)];
  const category = await trade();
  const report = { tenancyId: tenancy.id, categoryId: category.id, title: "Water in the kitchen", description: "It drips" };
  await act(() => createRequest(tenant, { ...report, urgency: "NORMAL" }));
  expect(phone.messages()).toEqual([]);

  const request = await act(() => createRequest(tenant, { ...report, urgency: "URGENT" }));
  const shared = { body: "Water in the kitchen", tag: expect.any(String) };
  expect(phone.messages()).toEqual([{ ...shared, title: "بلاغ عاجل من مستأجر", lang: "ar", dir: "rtl", url: `/ar/requests/${request.id}` }]);
  expect(computer.messages()).toEqual([{ ...shared, title: "A tenant reported an urgent problem", lang: "en", dir: "ltr", url: `/en/requests/${request.id}` }]);
});

test("invitation, offer and choice reach the people who wait for them", async () => {
  const { owner, tenant, plumber, request } = await repair("reported");
  const [ownerPhone, tenantPhone, workerPhone] = [await browserOf(owner), await browserOf(tenant), await browserOf(plumber)];
  const titles = (browser: typeof ownerPhone) => browser.messages().map(({ title }) => title);

  await act(() => openTender(owner, { requestId: request.id, mode: "INVITED", workerIds: [plumber.id], title: "Leak under the sink", brief: "Kitchen", deadline: days(3) }));
  const tender = await db.procurement.findFirstOrThrow({ where: { requestId: request.id } });
  expect(workerPhone.messages()).toMatchObject([{ title: "You can send an offer for a job", body: "Leak under the sink", url: `/en/tenders/${tender.id}` }]);

  await act(() => submitOffer(plumber, tender.id, offer()));
  expect(titles(ownerPhone)).toEqual(["A new offer arrived"]);
  const { id, version } = await db.offer.findFirstOrThrow({ where: { procurementId: tender.id } });
  await act(() => awardOffer(owner, id, version));
  expect(titles(workerPhone).slice(1)).toEqual(["Your offer was chosen. The address is ready for you"]);
  expect(titles(tenantPhone)).toEqual(["A worker was chosen for your problem"]);
  expect(titles(ownerPhone)).toHaveLength(1);
});

test("finished work asks the tenant to check it", async () => {
  const { tenant, plumber, request } = await repair("working");
  const phone = await browserOf(tenant);
  await act(() => finishWork(plumber, request.id, "New trap"));
  expect(phone.messages()).toMatchObject([{ title: "The work is finished. Is it fixed?", url: `/en/requests/${request.id}` }]);
});

test("the services get what they demand: our signature, a day to deliver, and nothing readable", async () => {
  const owner = await person("OWNER");
  const phone = await browserOf(owner);
  await tell(owner);
  const push = service.pushes.find(({ path }) => path === phone.path)!;
  expect(push.headers).toMatchObject({ ttl: "86400", urgency: "high", "content-encoding": "aes128gcm" });
  expect(push.headers.authorization).toMatch(new RegExp(`^vapid t=[\\w.-]+, k=${process.env.VAPID_PUBLIC_KEY}$`));
  expect(Buffer.from(push.body, "base64").toString("latin1")).not.toMatch(/offer|Leak/);
  expect(JSON.stringify(phone.messages())).not.toMatch(/Sami/);
});

test("nothing is sent twice, and nothing about what was undone", async () => {
  const owner = await person("OWNER");
  const phone = await browserOf(owner);
  await tell(owner, "same");
  await tell(owner, "same");
  expect(phone.messages()).toHaveLength(1);
  const undone = act(() =>
    db.$transaction(async (tx) => {
      await notify(tx, owner.id, "workerOfferSubmitted", randomUUID());
      throw new Error("undone");
    }),
  );
  await expect(undone).rejects.toThrow("undone");
  for (const work of later.splice(0)) await work();
  expect(phone.messages()).toHaveLength(1);
});

test("the end of a login ends its device: logging out, a new password, and a switched-off account", async () => {
  const email = `${randomUUID()}@example.test`;
  const password = "correct horse battery";
  const { headers, response } = await auth.api.signUpEmail({ body: { email, password, name: "Mona", role: "OWNER", locale: "en" } as never, returnHeaders: true });
  const cookie = headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
  const owner: Viewer = { id: response.user.id, name: "Mona", email, role: "OWNER" };
  const other = await browserOf(owner);
  const here = fakeBrowser(service.url);
  const { id } = await db.session.findFirstOrThrow({ where: { userId: owner.id, NOT: { id: other.session.id } } });
  await saveDevice(id, { ...here.device, locale: "en" });
  const devices = () => db.pushDevice.count({ where: { session: { userId: owner.id } } });
  expect(await devices()).toBe(2);

  await auth.api.signOut({ headers: new Headers({ cookie }) });
  expect(await devices()).toBe(1);
  await tell(owner);
  expect(here.read(service.pushes)).toEqual([]);
  expect(other.messages()).toHaveLength(1);

  const again = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
  const newCookie = again.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
  await auth.api.changePassword({ headers: new Headers({ cookie: newCookie }), body: { currentPassword: password, newPassword: `${password} 2`, revokeOtherSessions: true } });
  expect(await devices()).toBe(0);

  await browserOf(owner);
  await switchOff(await person("SUPER_ADMIN"), owner.id, "Asked for it");
  expect(await devices()).toBe(0);
});

test("a login that ran out gets nothing, also while it is still saved", async () => {
  const owner = await person("OWNER");
  const old = await browserOf(owner, { expiresAt: days(-1) });
  await tell(owner);
  expect(old.messages()).toEqual([]);
});

test("a browser that is gone is removed, and one whose service is in trouble stays", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const owner = await person("OWNER");
  const [gone, broken, moved, fine] = [await browserOf(owner, { folder: "gone" }), await browserOf(owner, { folder: "broken" }), await browserOf(owner, { folder: "moved" }), await browserOf(owner)];
  // One that signed up a moment ago may not be known everywhere yet.
  const fresh = await browserOf(owner, { folder: "gone" });
  await db.pushDevice.update({ where: { endpoint: gone.device.endpoint }, data: { createdAt: days(-1) } });
  await tell(owner);
  expect(fine.messages()).toHaveLength(1);
  const left = await db.pushDevice.findMany({ where: { session: { userId: owner.id } }, select: { endpoint: true } });
  expect(left.map(({ endpoint }) => endpoint).sort()).toEqual([broken, moved, fine, fresh].map(({ device }) => device.endpoint).sort());
  // It does not follow to another address, and the log does not contain the address of a device.
  expect(service.pushes.some(({ path }) => path === "/elsewhere")).toBe(false);
  expect(log).toHaveBeenCalledTimes(3);
  for (const { path } of [gone, broken, moved, fresh]) expect(log.mock.calls.join()).not.toContain(path);
  log.mockRestore();
});

test("one browser belongs to the last login that turned it on, and a login to its last browser", async () => {
  const [mona, lina] = [await person("OWNER", "Mona"), await person("OWNER", "Lina")];
  const browser = await browserOf(mona);
  await saveDevice((await logIn(lina)).id, { ...browser.device, locale: "en" });
  await tell(mona);
  expect(browser.messages()).toEqual([]);
  await tell(lina);
  expect(browser.messages()).toHaveLength(1);

  const next = fakeBrowser(service.url);
  const first = await browserOf(mona);
  await Promise.all([saveDevice(first.session.id, { ...next.device, locale: "en" }), saveDevice(first.session.id, { ...next.device, locale: "en" })]);
  expect(await db.pushDevice.findMany({ where: { sessionId: first.session.id }, select: { endpoint: true } })).toEqual([{ endpoint: next.device.endpoint }]);
});

test("a device with an address elsewhere or with broken keys is refused", async () => {
  const { id } = await logIn(await person("OWNER"));
  const { device } = fakeBrowser(service.url);
  await expect(saveDevice(id, { ...device, endpoint: "https://elsewhere.test/x", locale: "en" })).rejects.toMatchObject({ code: "UNKNOWN_PUSH_SERVICE" });
  await expect(saveDevice(id, { ...device, p256dh: "abc", locale: "en" })).rejects.toMatchObject({ code: "FAILED" });
  expect(await db.pushDevice.count({ where: { sessionId: id } })).toBe(0);
});

test("without the keys nothing is prepared, and the app works as before", async () => {
  const key = process.env.VAPID_PRIVATE_KEY!;
  vi.stubEnv("VAPID_PRIVATE_KEY", "");
  const owner = await person("OWNER");
  await withNews(() => notify(db, owner.id, "workerOfferSubmitted", randomUUID()));
  expect(later).toEqual([]);
  expect(await db.notification.count({ where: { recipientId: owner.id } })).toBe(1);
  vi.stubEnv("VAPID_PRIVATE_KEY", key);
});

test("many devices are all told", async () => {
  const owner = await person("OWNER");
  const browsers = await Promise.all(Array.from({ length: 45 }, () => browserOf(owner)));
  await tell(owner);
  expect(browsers.map((browser) => browser.messages().length)).toEqual(browsers.map(() => 1));
  await sendPushes([]);
});
