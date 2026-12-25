import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { endTenancy } from "@/server/services/memberships";
import { createRequest } from "@/server/services/requests";
import { home, person, repair } from "../integration/world";
import { sentence, visit } from "./visit";

test("a tenant reads what happens to open requests, leaves, and the owner checks the repair", async () => {
  const { owner, tenant, tenancy, category, request } = await repair("finished");
  await createRequest(tenant, { tenancyId: tenancy.id, categoryId: category.id, title: "Door", description: "It squeaks", urgency: "NORMAL" });

  const leaving = await visit(tenant, "/properties");
  await leaving.getByRole("button", { name: en.properties.leave }).click();
  const dialog = leaving.getByRole("dialog", { name: sentence("Leave unit 1?") });
  await dialog.getByText("2 requests there are still open:").waitFor();
  expect(await dialog.getByRole("link").allInnerTexts()).toEqual(["Leak under the sink", "Door"]);
  await dialog.getByText(en.properties.leaveOpen).waitFor();
  await dialog.getByRole("button", { name: en.properties.leave }).click();
  await leaving.getByText(en.success.unitLeft).waitFor();

  const owning = await visit(owner, `/requests/${request.id}`);
  await owning.getByRole("heading", { name: en.steps.mine.tenantGone }).waitFor();
  await owning.getByText(sentence("Tenant moved out on")).waitFor();
  await owning.getByText(en.events.TENANT_MOVED_OUT, { exact: true }).waitFor();
  expect(await owning.getByText(en.steps.mine.closeWithoutAnswer).count()).toBe(0);
  await owning.getByRole("button", { name: en.request.close }).click();
  await owning.getByText(en.success.requestClosed).waitFor();
  expect((await db.maintenanceRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe("CLOSED");
});

test("a worker who finishes after the tenant has left tells the owner", async () => {
  const { owner, plumber, tenancy, request } = await repair("working");
  await endTenancy(owner, tenancy.id);
  const working = await visit(plumber, `/requests/${request.id}`);
  await working.getByText(en.request.movedOutWORKER).waitFor();
  await working.getByRole("button", { name: en.request.finish }).click();
  await working.getByRole("dialog", { name: en.request.finishTitleOwner }).getByRole("button", { name: en.request.finish }).click();
  await working.getByText(en.success.workFinishedOwner).waitFor();
  await working.getByRole("heading", { name: en.steps.other.tenantGone }).waitFor();
});

test("the owner is asked with the same list, and without one when nothing is open", async () => {
  const [busy, quiet] = [await repair(), await home()];
  const ask = async ({ owner, building }: typeof quiet) => {
    const page = await visit(owner, `/properties/${building.id}`);
    await page.getByRole("button", { name: en.properties.endTenancy }).click();
    const dialog = page.getByRole("dialog", { name: sentence("Has Tenant moved out?") });
    await dialog.getByRole("button", { name: en.properties.endTenancyAction }).waitFor();
    return dialog;
  };
  await (await ask(busy)).getByText("1 request there is still open:").waitFor();
  expect(await (await ask(quiet)).getByRole("link").count()).toBe(0);
});

test("a tenant opens the notification about the new owner and finds the name", async () => {
  const { owner, unit, tenant, building } = await home();
  const buyer = await person("OWNER", "Samira");
  const giving = await visit(buyer, `/join/${unit.joinCode}`);
  await giving.getByRole("button", { name: en.properties.ask }).click();
  await giving.waitForURL("**/properties*");
  const owning = await visit(owner, "/properties");
  await owning.getByRole("button", { name: en.properties.approve }).click();
  await owning.getByRole("button", { name: en.properties.approveOwnerAction }).click();
  await owning.getByText(en.success.joinApproved).waitFor();

  const living = await visit(tenant, "/notifications");
  await living.getByRole("button", { name: sentence("Your unit now belongs to Samira") }).click();
  await living.waitForURL("**/properties");
  await living.getByText(sentence("Owner: Samira")).waitFor();
  await living.getByText(building.name).first().waitFor();
});
