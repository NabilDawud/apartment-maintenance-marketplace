import { expect, test } from "vitest";
import { placeValue } from "@/domain/places";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { submitOffer } from "@/server/services/offers";
import { reportAsOwner } from "@/server/services/requests";
import { awardOffer, openTender } from "@/server/services/tenders";
import { finishWork, startWork } from "@/server/services/work";
import { home, offer, person, trade, worker } from "../integration/world";
import { layoutProblems } from "./layout";
import { sentence, visit } from "./visit";

test("an owner reports a problem on the stairs, and the front door lights up", async () => {
  const { owner, building, unit } = await home();
  const category = await trade();
  const page = await visit(owner, `/properties/${building.id}`);
  await page.getByRole("link", { name: en.requests.report }).click();
  await page.waitForURL("**/requests/new?building=*");
  const place = page.getByLabel(en.report.where);
  expect(await place.locator("option:checked").innerText()).toBe(en.report.shared);
  expect(await place.locator("optgroup").getAttribute("label")).toBe("Olive Tower");
  expect(await place.locator("option").count()).toBe(4);
  await page.locator(`input[value="${category.id}"]`).check();
  await page.getByLabel(en.report.name).fill("The light on the stairs is out");
  await page.getByLabel(en.report.description).fill("Since yesterday, on the second floor");
  await page.getByRole("button", { name: en.report.send }).click();
  await page.getByText(en.success.requestSent).waitFor();
  await page.getByRole("heading", { name: en.steps.mine.findWorker }).waitFor();
  await page.getByText(sentence("Olive Tower, shared parts")).waitFor();
  await page.getByText(en.request.commentReadersOwner).waitFor();
  expect(await page.getByText(en.request.tenant, { exact: true }).count()).toBe(0);
  expect(await page.getByRole("button", { name: en.request.reject }).count()).toBe(0);
  const { id } = await db.maintenanceRequest.findFirstOrThrow({ where: { buildingId: building.id } });

  await page.getByRole("link", { name: en.nav.home, exact: true }).first().click();
  await page.getByRole("link", { name: "Shared parts of Olive Tower: waiting for you" }).click();
  await page.waitForURL(`**/requests/${id}`);

  // The form says that this place has an open request in this trade, and never stops anybody.
  await page.getByRole("link", { name: en.nav.home, exact: true }).first().click();
  await page.getByRole("link", { name: en.requests.report }).click();
  await page.waitForURL("**/requests/new");
  await page.getByText(en.report.whereHint).waitFor();
  const note = page.getByRole("status").filter({ hasText: "another request for this place" });
  await page.locator(`input[value="${category.id}"]`).check();
  await place.selectOption(placeValue({ unitId: unit.id }));
  expect(await note.count()).toBe(0);
  await place.selectOption(placeValue({ buildingId: building.id }));
  await note.waitFor();
  expect(await layoutProblems(page)).toEqual([]);
});

test("where nobody lives, the owner checks the repair, sends it back, and closes the request", async () => {
  const { owner, secondUnit } = await home();
  const category = await trade();
  const plumber = await worker(category.id, "Plumber");
  const { id } = await reportAsOwner(owner, { place: { unitId: secondUnit.id }, categoryId: category.id, title: "Cold radiator", description: "It stays cold", urgency: "NORMAL" });
  await openTender(owner, { requestId: id, mode: "INVITED", workerIds: [plumber.id], title: "Cold radiator", brief: "Cold radiator", deadline: null });
  const tender = await db.procurement.findFirstOrThrow({ where: { requestId: id } });
  await submitOffer(plumber, tender.id, offer());

  const owning = await visit(owner, `/requests/${id}`);
  await owning.getByRole("button", { name: en.tender.choose, exact: true }).click();
  await owning.getByRole("dialog").getByText(sentence("Plumber gets the address and the name of the owner.")).waitFor();
  await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { procurementId: tender.id } })).id, 1);

  const working = await visit(plumber, `/requests/${id}`);
  await working.getByText(en.explainNoTenant.WORKER.startWork).waitFor();
  await startWork(plumber, id);
  await working.reload();
  await working.getByRole("button", { name: en.request.finish }).click();
  const dialog = working.getByRole("dialog", { name: en.request.finishTitleOwner });
  await dialog.getByText(en.request.finishTextNoTenant).waitFor();
  await dialog.getByRole("button", { name: en.request.finish }).click();
  await working.getByText(en.success.workFinishedOwner).waitFor();

  await owning.goto(owning.url().replace(/\/requests.*/, "/notifications"));
  await owning.getByRole("button", { name: en.notifications.text.workCompletionReady }).click();
  await owning.getByRole("heading", { name: en.steps.mine.ownerChecks }).waitFor();
  await owning.getByRole("button", { name: en.request.sendBackAction }).click();
  await owning.getByLabel(en.request.sendBackReason).fill("It is still cold at the bottom");
  await owning.getByRole("dialog").getByRole("button", { name: en.request.sendBackAction }).click();
  await owning.getByText(en.success.workSentBack).waitFor();

  await working.reload();
  await working.getByText("It is still cold at the bottom").waitFor();
  await finishWork(plumber, id, null);
  await owning.reload();
  await owning.getByRole("button", { name: en.request.close }).click();
  await owning.getByRole("status").getByText(en.success.requestClosed).waitFor();
  await owning.getByText(en.request.rateText).waitFor();
});

test("an owner without a building learns what to do first", async () => {
  const page = await visit(await person("OWNER"), "/requests");
  await page.getByRole("link", { name: en.requests.report }).click();
  await page.getByRole("heading", { level: 1, name: en.report.noPlace }).waitFor();
  await page.getByRole("link", { name: en.home.ownerStartAction }).click();
  await page.waitForURL("**/properties/new");
});
