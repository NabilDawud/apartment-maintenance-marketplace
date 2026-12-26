import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { person, region, trade, worker } from "../integration/world";
import { visit } from "./visit";

test("an approved worker is asked before a change is sent, and nothing is sent without one", async () => {
  const viewer = await worker((await trade()).id, "Asked first");
  // The first version saved the line ends of the browser.
  await db.workerProfile.update({ where: { id: viewer.id }, data: { bio: "Ten years\r\nof plumbing" } });
  const page = await visit(viewer, "/profile");
  const send = page.getByRole("button", { name: en.ui.save });
  const question = page.getByRole("dialog", { name: en.profile.againTitle });
  const status = page.getByRole("heading", { level: 2 }).first();
  expect(await status.innerText()).toBe(en.profile.APPROVED);

  await send.click();
  await page.getByText(en.success.profileUnchanged).waitFor();
  expect(await question.isVisible()).toBe(false);

  await page.getByLabel(en.profile.bio).fill("Now also heating");
  await send.click();
  await question.getByText(en.profile.again).waitFor();
  await question.getByRole("button", { name: en.ui.back }).click();
  await page.reload();
  expect(await status.innerText()).toBe(en.profile.APPROVED);

  await page.getByLabel(en.profile.bio).fill("Now also heating");
  await send.click();
  await question.getByRole("button", { name: en.profile.send }).click();
  await page.getByText(en.success.profileSent).waitFor();
  await page.getByRole("heading", { name: en.profile.PENDING_REVIEW }).waitFor();
});

test("a change of areas is saved at once, without a question and without a new check", async () => {
  const viewer = await worker((await trade()).id, "Works in more places");
  const elsewhere = await region("ELSEWHERE");
  const page = await visit(viewer, "/profile");
  await page.getByText(en.profile.areasFree).waitFor();
  const box = page.locator(`input[name="areaIds"][value="${elsewhere}"]`);
  await box.check();
  await page.getByRole("button", { name: en.ui.save }).click();
  await page.getByText(en.success.areasSaved).waitFor();
  expect(await page.getByRole("dialog", { name: en.profile.againTitle }).isVisible()).toBe(false);
  await page.reload();
  expect(await box.isChecked()).toBe(true);
  await page.getByRole("heading", { level: 2, name: en.profile.APPROVED }).waitFor();

  // Together with something else, the question comes, because that is checked again.
  await box.uncheck();
  await page.getByLabel(en.profile.years).fill("12");
  await page.getByRole("button", { name: en.ui.save }).click();
  await page.getByRole("dialog", { name: en.profile.againTitle }).waitFor();
});

test("somebody who applies for the first time sends the profile for checking", async () => {
  const page = await visit(await person("WORKER"), "/profile");
  await page.getByRole("button", { name: en.profile.send }).waitFor();
  expect(await page.getByText(en.profile.areasFree).count()).toBe(0);
});
