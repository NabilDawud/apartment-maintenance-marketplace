import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { region, repair, worker } from "../integration/world";
import { sentence, visit } from "./visit";

test("an owner asks the workers of the area, and sees who is from elsewhere", async () => {
  const { owner, category, building, request } = await repair("reported");
  await worker(category.id, "Aaron from elsewhere", true, await region("ELSEWHERE"));
  const page = await visit(owner, `/requests/${request.id}`);
  await page.getByText(sentence(en.tender.publicNear.replace("{area}", "Ramallah"))).waitFor();
  const workers = page.locator("label", { has: page.getByRole("checkbox") });
  await workers.first().waitFor();
  // The workers of the area come first, whatever their names are.
  const texts = await workers.allInnerTexts();
  expect(texts.map((text) => text.includes(en.tender.far))).toEqual([false, true]);
  expect(texts[1]).toContain("Aaron from elsewhere");

  await db.building.update({ where: { id: building.id }, data: { regionId: null } });
  await page.reload();
  await page.getByText(en.tender.noRegion).waitFor();
});

test("the owner of a building from before chooses its part of the country", async () => {
  const { owner, building } = await repair("reported");
  await db.building.update({ where: { id: building.id }, data: { regionId: null } });
  const page = await visit(owner, `/properties/${building.id}`);
  await page.getByText(en.properties.noRegion).waitFor();
  await page.getByRole("button", { name: en.properties.edit }).click();
  const form = page.getByRole("dialog", { name: en.properties.editTitle });
  const save = form.getByRole("button", { name: en.ui.save });
  await save.click();
  await form.getByText(en.errors.REQUIRED).waitFor();
  await form.getByLabel(en.properties.region).selectOption(await region());
  await save.click();
  await form.waitFor({ state: "hidden" });
  await page.getByText(en.properties.noRegion).waitFor({ state: "hidden" });
  expect((await db.building.findUniqueOrThrow({ where: { id: building.id } })).regionId).toBe(await region());
});
