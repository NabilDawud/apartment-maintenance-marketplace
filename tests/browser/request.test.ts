import { expect, test } from "vitest";
import { limits } from "@/domain/limits";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { requestDetails } from "@/server/queries/requests";
import { askToJoin, decideOwnership } from "@/server/services/memberships";
import { closeRequest, createRequest } from "@/server/services/requests";
import { awardOffer, closeTender } from "@/server/services/tenders";
import { confirmWork, rateWorker } from "@/server/services/work";
import { person, repair } from "../integration/world";
import { sentence, visit } from "./visit";

test("a comment is read by the people the form named, also when a worker is chosen in the meantime", async () => {
  const world = await repair("offered");
  const page = await visit(world.tenant, `/requests/${world.request.id}`);
  await page.getByText(en.request.commentReaders).waitFor();
  await awardOffer(world.owner, world.offerId, 1);

  await page.getByLabel(en.request.comment).fill("Is that a fair price?");
  await page.getByRole("button", { name: en.request.commentAction }).click();
  await page.getByRole("listitem").filter({ hasText: "Is that a fair price?" }).waitFor();

  expect(JSON.stringify(await requestDetails(world.owner, world.request.id))).toContain("Is that a fair price?");
  expect(JSON.stringify(await requestDetails(world.plumber, world.request.id))).not.toContain("Is that a fair price?");
});

test("the longest description a tenant can write goes to the workers as it is", async () => {
  const { owner, tenant, tenancy, category, plumber } = await repair("reported");
  const description = `${"Water drips. ".repeat(300).slice(0, limits.description - 1)}!`;
  const { id } = await createRequest(tenant, { tenancyId: tenancy.id, categoryId: category.id, title: "Long report", description, urgency: "NORMAL" });
  const page = await visit(owner, `/requests/${id}`);
  await page.getByText("0 characters left", { exact: true }).waitFor();
  await page.getByRole("checkbox", { name: /Plumber/ }).check();
  await page.getByRole("button", { name: en.tender.ask, exact: true }).click();
  await expect.poll(() => db.tenderInvitation.count({ where: { workerId: plumber.id, procurement: { requestId: id, sanitizedBrief: description } } })).toBe(1);
});

test("the owner changes the title before workers read it, and finds it again when asking a second time", async () => {
  const { owner, tenant, tenancy, category, plumber } = await repair("reported");
  const { id } = await createRequest(tenant, { tenancyId: tenancy.id, categoryId: category.id, title: "Leak at Samira's, flat 7", description: "Water drips.", urgency: "NORMAL" });
  const page = await visit(owner, `/requests/${id}`);
  const title = page.getByLabel(en.tender.name);
  expect(await title.inputValue()).toBe("Leak at Samira's, flat 7");
  await title.fill("Leak under a kitchen sink");
  await page.getByRole("checkbox", { name: /Plumber/ }).check();
  await page.getByRole("button", { name: en.tender.ask, exact: true }).click();
  // The history says it with the same words.
  await page.getByText(en.success.tenderOpened).first().waitFor();

  const working = await visit(plumber, "/notifications");
  await working.getByText("Leak under a kitchen sink").waitFor();
  expect(await working.getByText("Samira").count()).toBe(0);

  const { id: tenderId } = await db.procurement.findFirstOrThrow({ where: { requestId: id } });
  await closeTender(owner, tenderId);
  await page.reload();
  expect(await title.inputValue()).toBe("Leak under a kitchen sink");
  await page.getByRole("heading", { name: "Leak at Samira's, flat 7" }).waitFor();
});

test("the second owner reads who decided and whose unit it is, and gives their own rating", async () => {
  const { owner, tenant, building, unit, plumber, request } = await repair("finished");
  const landlord = await person("OWNER", "Unit owner");
  await askToJoin(landlord, unit.joinCode);
  await decideOwnership(owner, (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id } })).id, "APPROVED");
  await db.building.update({ where: { id: building.id }, data: { canManageUnitRequests: true } });
  await confirmWork(tenant, request.id);
  await closeRequest(owner, request.id);
  await rateWorker(owner, request.id, 5, "Quick and clean\nCame on time");

  const page = await visit(landlord, "/notifications");
  const news = page.getByRole("button", { name: /The other owner closed a request/ });
  await news.getByText(sentence("Owner,")).waitFor();
  await news.click();
  await page.waitForURL(`**/requests/${request.id}`);
  await page.getByRole("heading", { name: en.request.rate }).waitFor();
  expect(await page.getByText("Quick and clean").count()).toBe(0);
  await page.getByRole("radio", { name: "3 of 5" }).check({ force: true });
  await page.getByRole("button", { name: en.request.rateAction }).click();
  await page.getByRole("heading", { name: en.request.rated }).waitFor();
  expect(await db.ownerFeedback.count({ where: { workerId: plumber.id } })).toBe(2);

  const first = await visit(owner, `/requests/${request.id}`);
  expect(await first.getByText("Quick and clean").innerText()).toBe("Quick and clean\nCame on time");
  await first.getByText("Unit owner", { exact: true }).waitFor();
});
