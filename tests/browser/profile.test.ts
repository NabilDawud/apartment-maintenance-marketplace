import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { trade, worker } from "../integration/world";
import { visit } from "./visit";

test("an approved worker is asked before a change is sent, and nothing is sent without one", async () => {
  const viewer = await worker((await trade()).id, "Asked first");
  // The first version saved the line ends of the browser.
  await db.workerProfile.update({ where: { id: viewer.id }, data: { bio: "Ten years\r\nof plumbing" } });
  const page = await visit(viewer, "/profile");
  const send = page.getByRole("button", { name: en.profile.send });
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
