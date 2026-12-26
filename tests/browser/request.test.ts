import { expect, test } from "vitest";
import { limits } from "@/domain/limits";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { requestDetails } from "@/server/queries/requests";
import { createRequest } from "@/server/services/requests";
import { awardOffer } from "@/server/services/tenders";
import { repair } from "../integration/world";
import { visit } from "./visit";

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
