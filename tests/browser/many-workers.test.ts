import { beforeAll, expect, test } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { manyWorkers, repair } from "../integration/world";
import { visit } from "./visit";

let world: Awaited<ReturnType<typeof repair>>;

/** With the one of the world: 31 workers in one trade. */
beforeAll(async () => {
  world = await repair("reported");
  await manyWorkers(world.category.id, Array.from({ length: 30 }, (_, index) => `Worker ${String(index).padStart(2, "0")}`));
});

test("the page of workers has pages and a search, and both keep the trade", async () => {
  const { owner, category } = world;
  const page = await visit(owner, `/workers?category=${category.code}`, { locale: "ar" });
  const rows = page.getByRole("main").getByRole("link", { name: /Worker|Plumber/ });
  await expect.poll(() => rows.count()).toBe(20);
  await page.getByRole("link", { name: ar.ui.next }).click();
  await page.waitForURL(`**/workers?category=${category.code}&page=2`);
  await page.getByText("Worker 29").waitFor();
  await page.getByLabel(ar.ui.searchName).fill("worker 0");
  await page.getByRole("button", { name: ar.ui.find }).click();
  await page.waitForURL((url) => url.searchParams.get("search") === "worker 0" && url.searchParams.get("category") === category.code && !url.searchParams.has("page"));
  await page.getByText("Worker 29").waitFor({ state: "detached" });
  await expect.poll(() => rows.count()).toBe(10);
  await page.getByLabel(ar.ui.searchName).fill("nobody like this");
  await page.getByRole("button", { name: ar.ui.find }).click();
  await page.getByText(ar.ui.nobodyFound).waitFor();
});

test("an owner finds workers by name when asking for offers, and those already chosen stay", async () => {
  const { owner, request } = world;
  const page = await visit(owner, `/requests/${request.id}`);
  const boxes = page.getByRole("checkbox");
  const search = page.getByLabel(en.ui.searchName);
  await page.getByText(en.ui.firstOf.replace("{shown}", "10").replace("{count}", "31")).waitFor();
  expect(await boxes.count()).toBe(10);

  await search.fill("worker 27");
  await page.getByRole("checkbox", { name: /Worker 27/ }).check();
  await search.fill("WORKER 1");
  await page.getByRole("checkbox", { name: /Worker 13/ }).check();
  // Ten are found, and the one from before stays below them.
  expect(await boxes.count()).toBe(11);
  expect(await page.getByRole("checkbox", { name: /Worker 27/ }).isChecked()).toBe(true);
  // One that is taken back disappears with the next search.
  await page.getByRole("checkbox", { name: /Worker 13/ }).uncheck();
  await search.fill("xyz");
  await page.getByText(en.ui.nobodyFound).waitFor();
  expect(await boxes.count()).toBe(1);
  // Enter searches, and does not send the form.
  await search.fill("Worker 05");
  await search.press("Enter");
  await page.getByRole("checkbox", { name: /Worker 05/ }).check();
  await page.getByRole("button", { name: en.tender.ask, exact: true }).click();
  await page.getByText(en.success.tenderOpened).first().waitFor();
  const asked = await db.tenderInvitation.findMany({ where: { procurement: { requestId: request.id } }, select: { worker: { select: { user: { select: { name: true } } } } } });
  expect(asked.map(({ worker }) => worker.user.name).sort()).toEqual(["Worker 05", "Worker 27"]);

  // More workers for the open round: without those who were asked already, and with an empty search each time.
  await page.getByRole("button", { name: en.tender.change }).click();
  const dialog = page.getByRole("dialog", { name: en.tender.changeTitle });
  await dialog.getByText(en.ui.firstOf.replace("{shown}", "10").replace("{count}", "29")).waitFor();
  await dialog.getByLabel(en.ui.searchName).fill("Worker 27");
  await dialog.getByText(en.ui.nobodyFound).waitFor();
  await dialog.getByLabel(en.ui.searchName).fill("Worker 28");
  await dialog.getByRole("checkbox", { name: /Worker 28/ }).check();
  await dialog.getByRole("button", { name: en.ui.save }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: en.tender.change }).click();
  await dialog.getByText(en.ui.firstOf.replace("{shown}", "10").replace("{count}", "28")).waitFor();
  expect(await dialog.getByRole("checkbox", { checked: true }).count()).toBe(0);
});
