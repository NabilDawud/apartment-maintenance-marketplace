import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { awardOffer, changeTender } from "@/server/services/tenders";
import { submitProfile } from "@/server/services/workers";
import { repair, worker } from "../integration/world";
import { visit } from "./visit";

test("an old invitation opens a page that says what happened", async () => {
  const { owner, category, tenderId, offerId } = await repair("offered");
  const second = await worker(category.id, "Second");
  await changeTender(owner, tenderId, { workerIds: [second.id], openToAll: false, deadline: null });
  await awardOffer(owner, offerId, 1);
  const page = await visit(second, "/notifications");
  await page.getByRole("button", { name: /Leak under the sink/ }).first().click();
  await page.getByRole("heading", { name: en.tenders.notChosen }).waitFor();
  expect(await page.getByRole("button", { name: en.tenders.send }).count()).toBe(0);
});

test("a worker whose profile is checked again reads that, and the owner can still open the worker's page", async () => {
  const { owner, plumber, category, request, tenderId } = await repair("offered");
  const { areaId } = await db.workerServiceArea.findFirstOrThrow({ where: { workerId: plumber.id } });
  await submitProfile(plumber, { bio: "UNCHECKED", yearsOfExperience: 10, categoryIds: [category.id], areaIds: [areaId] });

  const working = await visit(plumber, `/tenders/${tenderId}`);
  await working.getByText(en.tenders.onHold).waitFor();
  await working.getByRole("link", { name: en.tenders.openProfile }).click();
  await working.getByRole("heading", { name: en.profile.PENDING_REVIEW }).waitFor();

  const owning = await visit(owner, `/requests/${request.id}`);
  await owning.getByRole("link", { name: "Plumber" }).click();
  await owning.getByText(en.workers.unavailable).waitFor();
  expect(await owning.getByText("UNCHECKED").count()).toBe(0);
});
