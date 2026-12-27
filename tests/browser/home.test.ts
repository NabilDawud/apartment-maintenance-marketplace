import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { askToJoin } from "@/server/services/memberships";
import { suspendWorker } from "@/server/services/people";
import { createBuilding } from "@/server/services/properties";
import { home, joinUnit, person, region, repair } from "../integration/world";
import { sentence, visit } from "./visit";

const LIT = '.window[data-light="lit"]';

test("the tenant's lit window is the unit that waits for them, and leads there", async () => {
  const { owner, tenant, secondUnit, request } = await repair("finished");
  await joinUnit(owner, tenant, secondUnit);
  const page = await visit(tenant, "/dashboard");
  expect(await page.locator(LIT).allInnerTexts()).toEqual(["1"]);
  await page.getByRole("link", { name: "Unit 1: waiting for you" }).click();
  await page.waitForURL(`**/requests/${request.id}`);
});

test("a request to join lights the window of its unit, and the window leads to the answer", async () => {
  const { owner, building, secondUnit } = await home();
  await askToJoin(await person("TENANT", "Newcomer"), secondUnit.joinCode);
  const page = await visit(owner, "/dashboard");
  expect(await page.locator(LIT).allInnerTexts()).toEqual(["2"]);
  await page.locator(LIT).click();
  await page.waitForURL("**/properties#asking");
  await page.getByText(sentence("Newcomer wants to join unit 2 in Olive Tower")).waitFor();
  await page.goto(page.url().replace(/#.*/, `/${building.id}`));
  await page.getByRole("link", { name: en.properties.asking }).waitFor();
});

test("“Report a problem” on the card of a unit opens the form for this unit", async () => {
  const { owner, tenant, secondUnit } = await home();
  const page = await visit(tenant, "/properties");
  await page.getByRole("heading", { level: 1, name: en.properties.tenantTitle, exact: true }).waitFor();
  await joinUnit(owner, tenant, secondUnit);
  await page.reload();
  await page.getByRole("heading", { level: 1, name: en.properties.tenantTitleMany, exact: true }).waitFor();
  await page.getByRole("link", { name: en.nav.unitsMany, exact: true }).waitFor();
  for (const label of ["1", "2"]) {
    await page.getByRole("listitem").filter({ has: page.locator(".plate", { hasText: label }) }).getByRole("link", { name: en.requests.report }).click();
    await page.getByRole("radio", { name: sentence(`Olive Tower, unit ${label}`), checked: true }).waitFor();
    await page.goBack();
  }
});

test("a suspended worker reads it on the home page, also while a job waits for them", async () => {
  const { plumber } = await repair("chosen");
  await suspendWorker(await person("SUPER_ADMIN"), plumber.id, "Two complaints\nin one week");
  const page = await visit(plumber, "/dashboard");
  await page.getByRole("heading", { level: 1, name: "1 thing is waiting for you" }).waitFor();
  await page.getByText(en.home.workerStopped, { exact: true }).waitFor();
  expect(await page.getByText(/Two complaints/).innerText()).toMatch(/Two complaints\nin one week/);
});

test("the drawing says when there are more buildings than it shows", async () => {
  const owner = await person("OWNER");
  const add = async (name: string) => createBuilding(owner, { name, address: "1 Main Street", area: "Ramallah", regionId: await region(), canManageUnitRequests: false }, { labels: ["1"], type: "APARTMENT", floor: null });
  for (let count = 1; count <= 6; count++) await add(`House ${count}`);
  const page = await visit(owner, "/dashboard");
  const more = page.getByRole("link", { name: /more building/ });
  await page.getByText("House 6").waitFor();
  expect(await more.count()).toBe(0);
  await add("House 7");
  await add("House 8");
  await page.reload();
  await more.filter({ hasText: "2 more buildings" }).click();
  await page.getByText("House 8").first().waitFor();
});
