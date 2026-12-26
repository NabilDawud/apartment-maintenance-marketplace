import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { person } from "../integration/world";
import { visit } from "./visit";

/** Someone with 60 notifications. Only the 10 oldest are unread, so none of them is on the first page. */
async function busyPerson() {
  const viewer = await person("TENANT", "Lina");
  await db.notification.createMany({
    data: Array.from({ length: 60 }, (_, index) => ({
      recipientId: viewer.id,
      eventType: "commentAdded",
      messageKey: "commentAdded",
      resourceId: "gone",
      parameters: { requestTitle: `Request ${index + 1}` },
      deduplicationKey: `${viewer.id}:${index}`,
      createdAt: new Date(Date.now() - (60 - index) * 60_000),
      readAt: index < 10 ? null : new Date(),
    })),
  });
  return viewer;
}
const unread = (id: string) => db.notification.count({ where: { recipientId: id, readAt: null } });

test("older notifications are on the next page, and can be opened there", async () => {
  const viewer = await busyPerson();
  const page = await visit(viewer, "/notifications");
  const rows = page.locator("main li");
  // The page may show that it is loading first.
  await expect.poll(() => rows.count()).toBe(50);
  await page.getByRole("link", { name: en.ui.next }).click();
  await page.waitForURL(/page=2/);
  await expect.poll(() => rows.count()).toBe(10);
  expect(await rows.last().innerText()).toMatch(/Request 1\W/);
  expect(await page.getByRole("link", { name: en.ui.next }).count()).toBe(0);

  await rows.last().getByRole("button").click();
  await expect.poll(() => unread(viewer.id)).toBe(9);
});

test("all can be marked as read while the bell shows a number, also when the page shows none of them", async () => {
  const viewer = await busyPerson();
  const page = await visit(viewer, "/notifications");
  await page.getByRole("button", { name: en.notifications.readAll }).click();
  await expect.poll(() => unread(viewer.id)).toBe(0);
  await expect.poll(() => page.getByRole("button", { name: en.notifications.readAll }).count()).toBe(0);
});
