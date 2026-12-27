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
  // With an Arabic keyboard, "2" is "٢".
  await form.getByLabel(en.properties.labels).fill("٢");
  await form.getByRole("button", { name: en.properties.addUnits }).click();
  await form.getByText(sentence("Already in this building: 2.")).waitFor();
});

test("floors stand in order however they were typed, and read well with a word and with a number", async () => {
  const { owner, building, unit, secondUnit } = await home();
  await db.unit.update({ where: { id: unit.id }, data: { floor: "الطابق الثاني" } });
  await db.unit.update({ where: { id: secondUnit.id }, data: { floor: "roof" } });
  const add = (label: string, floor: string) => db.unit.create({ data: { buildingId: building.id, ownerId: owner.id, label, floor, type: "APARTMENT", joinCode: crypto.randomUUID() } });
  await add("3", "basement 2");
  await add("4", "first");
  await add("5", "قبو");
  const page = await visit(owner, `/properties/${building.id}`);
  const drawing = await page.getByRole("group", { name: sentence(building.name) }).innerText();
  expect(drawing.split("\n").filter((line) => /^\d$/.test(line))).toEqual(["2", "1", "4", "5", "3"]);
  for (const [id, text] of [[unit.id, "(Floor 2)"], [secondUnit.id, "(roof)"]]) await page.locator(`#unit-${id}`).getByText(sentence(text)).waitFor();
  await page.getByText("(قبو)").waitFor();
});

test("a unit of another owner is taken back instead of archived, and its owner can give it back", async () => {
  const { owner, building, unit, secondUnit } = await home();
  const landlord = await person("OWNER", "Landlord");
  const hand = () => db.unit.updateMany({ where: { id: { in: [unit.id, secondUnit.id] } }, data: { ownerId: landlord.id } });
  await hand();
  const page = await visit(owner, `/properties/${building.id}`);
  const take = page.getByRole("button", { name: sentence("Take back unit 2") });
  await take.click();
  const question = page.getByRole("dialog", { name: sentence("Take back unit 2?") });
  await question.getByText(sentence("The unit moves from the account of Landlord to yours.")).waitFor();
  expect(await page.getByRole("button", { name: sentence("Archive unit 2") }).count()).toBe(0);
  await question.getByRole("button", { name: sentence("Take back unit 2") }).click();
  await page.getByText(en.success.unitTakenBack).waitFor();
  await page.getByRole("button", { name: sentence("Archive unit 2") }).waitFor();
  await take.waitFor({ state: "hidden" });

  const giving = await visit(landlord, "/properties");
  await giving.getByRole("button", { name: en.properties.giveUnit }).click();
  await giving.getByRole("dialog", { name: sentence("Give unit 1 back?") }).getByRole("button", { name: en.properties.giveUnit }).click();
  await giving.getByText(en.success.unitGivenBack).waitFor();
  await giving.getByRole("heading", { name: en.properties.others }).waitFor({ state: "hidden" });
  expect(await db.unit.count({ where: { buildingId: building.id, ownerId: owner.id } })).toBe(2);
});

test("the owner replaces a code while a tenant lives there, and an old page can't replace the new one", async () => {
  const { owner, building, unit } = await home();
  const shown = `${unit.joinCode.slice(0, 4)}-${unit.joinCode.slice(4)}`;
  const page = await visit(owner, `/properties/${building.id}`);
  const old = await visit(owner, `/properties/${building.id}`);
  const row = (where: typeof page) => where.locator(`#unit-${unit.id}`);
  const renew = async (where: typeof page) => {
    await row(where).getByRole("button", { name: sentence("New code for unit 1") }).click();
    await where.getByRole("dialog", { name: sentence("New code for unit 1?") }).getByRole("button", { name: en.properties.newCodeAction }).click();
  };
  await row(old).getByText(shown).waitFor();
  await renew(page);
  await page.getByText(en.success.codeRenewed).waitFor();
  await row(page).getByText(shown).waitFor({ state: "hidden" });
  const { joinCode } = await db.unit.findUniqueOrThrow({ where: { id: unit.id } });
  const next = `${joinCode.slice(0, 4)}-${joinCode.slice(4)}`;
  await row(page).getByText(next).waitFor();
  await row(page).getByText(sentence("Tenant, since")).waitFor();

  await renew(old);
  await old.getByRole("dialog").getByText(en.errors.CODE_CHANGED).waitFor();
  await old.getByRole("dialog").getByRole("button", { name: en.ui.back }).click();
  await row(old).getByText(next).waitFor();

  const guest = await visit(null, `/join/${unit.joinCode}`);
  await guest.getByRole("heading", { level: 1, name: en.join.invalid }).waitFor();
  await guest.goto(guest.url().replace(unit.joinCode, joinCode));
  await guest.getByRole("heading", { level: 1, name: "Join unit 1 in Olive Tower" }).waitFor();
});
