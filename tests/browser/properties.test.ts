import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { home, person } from "../integration/world";
import { sentence, visit } from "./visit";

test("someone who only owns a unit in another building sees this unit first", async () => {
  const { unit } = await home();
  const landlord = await person("OWNER", "Landlord");
  await db.unit.update({ where: { id: unit.id }, data: { ownerId: landlord.id } });
  const page = await visit(landlord, "/properties");
  await page.getByRole("heading", { level: 2 }).first().waitFor();
  expect(await page.getByRole("heading", { level: 2 }).allInnerTexts()).toEqual([en.properties.others, en.properties.joinOwner]);
  expect(await page.getByText(en.properties.none).count()).toBe(0);
  await page.getByRole("link", { name: en.properties.add }).waitFor();
});

test("a unit cannot be added twice with characters that nobody can see", async () => {
  const { owner, building } = await home();
  const page = await visit(owner, `/properties/${building.id}`);
  const form = page.getByRole("dialog", { name: en.properties.addUnits });
  const add = async (labels: string) => {
    await page.getByRole("button", { name: en.properties.addUnits }).first().click();
    await form.getByLabel(en.properties.labels).fill(labels);
    await form.getByRole("button", { name: en.properties.addUnits }).click();
  };
  await add("\u0650\u0650A03, B1\u200b");
  await form.waitFor({ state: "hidden" });
  expect((await db.unit.findMany({ where: { buildingId: building.id }, orderBy: { label: "asc" } })).map(({ label }) => label)).toEqual(["1", "2", "A03", "B1"]);
  await add("A03");
  await form.getByText(sentence("Already in this building: A03.")).waitFor();
});
