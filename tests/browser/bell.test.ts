import type { Page } from "playwright";
import { expect, inject, test } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { notify } from "@/server/events";
import { person } from "../integration/world";
import { visit } from "./visit";

let events = 0;
/** Something happens that this person gets a notification about. */
const happen = (id: string) => notify(db, id, "commentAdded", `bell-${id}-${++events}`, { requestTitle: `Leak ${events}` });

/** Counts what the page asks for. The clock of the page only moves when the test says so. */
async function open(path = "/dashboard", options: Parameters<typeof visit>[2] = {}) {
  const viewer = await person("OWNER", "Mona");
  const page = await visit(viewer, path, options);
  let asked = 0;
  page.on("request", (request) => void (new URL(request.url()).pathname === "/api/unread" && asked++));
  await page.clock.install();
  await page.reload({ waitUntil: "networkidle" });
  return { viewer, page, asked: () => asked };
}

const bell = (page: Page) => page.getByRole("link", { name: new RegExp(`^${en.nav.notifications}`) });
const number = (page: Page) => bell(page).locator("[aria-hidden]:not(svg)").innerText();
const minutes = (page: Page, count: number) => page.clock.runFor(count * 60_000);

async function setVisible(page: Page, state: "visible" | "hidden") {
  await page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

test("a new notification shows within a minute, and nothing is asked before", async () => {
  const { viewer, page, asked } = await open();
  expect(await bell(page).innerText()).toBe(en.nav.notifications);
  await happen(viewer.id);
  expect(asked()).toBe(0);
  await minutes(page, 1);
  await expect.poll(() => number(page)).toBe("1");
  expect(asked()).toBe(1);
});

test("opening another page asks at once, also for the bell at the top of a phone", async () => {
  const { viewer, page, asked } = await open("/dashboard", { width: 390 });
  await happen(viewer.id);
  await page.getByRole("link", { name: en.nav.buildings }).click();
  await page.waitForURL(/\/properties$/);
  await expect.poll(() => bell(page).getAttribute("aria-label")).toBe("Notifications: 1 new notification");
  expect(asked()).toBe(1);
});

test("a hidden tab asks nothing, and coming back asks once", async () => {
  const { viewer, page, asked } = await open();
  await setVisible(page, "hidden");
  await happen(viewer.id);
  await minutes(page, 4);
  expect(asked()).toBe(0);
  await setVisible(page, "visible");
  await expect.poll(() => number(page)).toBe("1");
  expect(asked()).toBe(1);
});

test("a tab that nobody uses stops asking, until somebody uses it again", async () => {
  const { viewer, page, asked } = await open();
  for (let minute = 1; minute <= 4; minute++) {
    await minutes(page, 1);
    await expect.poll(asked).toBe(minute);
  }
  await minutes(page, 60);
  expect(asked()).toBe(4);
  await happen(viewer.id);
  await page.keyboard.press("Tab");
  await expect.poll(() => number(page)).toBe("1");
  expect(asked()).toBe(5);
});

test("after the login has ended, nothing is asked any more and no error appears", async () => {
  const { viewer, page, asked } = await open();
  await db.session.deleteMany({ where: { userId: viewer.id } });
  await minutes(page, 1);
  await expect.poll(asked).toBe(1);
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Tab");
  await minutes(page, 3);
  await setVisible(page, "visible");
  expect(asked()).toBe(1);
  expect(await page.getByRole("alert").filter({ hasText: /\S/ }).count()).toBe(0);
  expect(page.url()).toBe(`${inject("appUrl")}/en/dashboard`);
});

test("reading everything clears a number that came later than the page", async () => {
  const { viewer, page } = await open("/notifications");
  await happen(viewer.id);
  await minutes(page, 1);
  await expect.poll(() => number(page)).toBe("1");
  // The list itself is still the old one. Pressing the bell loads it again.
  await bell(page).click();
  await page.getByRole("button", { name: en.notifications.readAll }).click();
  await expect.poll(() => bell(page).innerText()).toBe(en.nav.notifications);
});

test("in Arabic the number is there too", async () => {
  const { viewer, page } = await open("/dashboard", { locale: "ar" });
  await happen(viewer.id);
  await happen(viewer.id);
  await minutes(page, 1);
  await expect.poll(() => page.getByRole("link", { name: new RegExp(`^${ar.nav.notifications}`) }).innerText()).toContain("إشعاران جديدان");
});

test("the address gives only the number, only to the person themselves, and no copy is kept", async () => {
  const { viewer, page } = await open();
  await happen(viewer.id);
  await happen((await person("OWNER")).id);
  const url = `${inject("appUrl")}/api/unread`;
  const answer = await page.request.get(url);
  expect(await answer.json()).toEqual({ unread: 1 });
  expect(answer.headers()["cache-control"]).toMatch(/no-store/);
  const stranger = await fetch(url);
  expect(stranger.status).toBe(401);
  expect(await stranger.text()).toBe("");
});
