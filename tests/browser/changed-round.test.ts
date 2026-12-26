import { expect, test } from "vitest";
import { formatDate } from "@/domain/dates";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { askToJoin } from "@/server/services/memberships";
import { switchOff } from "@/server/services/people";
import { changeTender } from "@/server/services/tenders";
import { days, home, person, repair } from "../integration/world";
import { visit } from "./visit";

test("a worker reads the new last day, and the notification opens the job", async () => {
  const { owner, plumber, tenderId } = await repair("offers");
  const deadline = days(2);
  await changeTender(owner, tenderId, { workerIds: [], openToAll: false, deadline });
  const page = await visit(plumber, "/notifications");
  await page.getByRole("button", { name: `The last day for offers is now ${formatDate(deadline, "en")}` }).click();
  await page.waitForURL(`**/tenders/${tenderId}`);
  await page.goBack();
  await changeTender(owner, tenderId, { workerIds: [], openToAll: false, deadline: null });
  await page.reload();
  await page.getByText("There is no last day for offers any more").waitFor();
});

test("the owner saves the window without a change, and reads that nothing changed", async () => {
  const { owner, request } = await repair("offers");
  const page = await visit(owner, `/requests/${request.id}`);
  const save = async () => {
    await page.getByRole("button", { name: en.tender.change }).click();
    await page.getByRole("dialog").getByRole("button", { name: en.ui.save }).click();
  };
  // The first time, the day of this test becomes a whole day, as the form saves it.
  await save();
  await page.getByText(en.success.saved).waitFor();
  const lines = () => db.auditEvent.count({ where: { resourceId: request.id, action: "TENDER_CHANGED" } });
  expect(await lines()).toBe(1);
  await page.reload();
  await save();
  await page.getByText(en.success.unchanged).waitFor();
  expect(await lines()).toBe(1);
});

test("the owner approves somebody whose account was just switched off, and reads why that does not work", async () => {
  const { owner, secondUnit } = await home();
  const tenant = await person("TENANT", "Asking tenant");
  await askToJoin(tenant, secondUnit.joinCode);
  const page = await visit(owner, "/properties");
  await page.getByRole("button", { name: en.properties.approve }).waitFor();
  await switchOff(await person("SUPER_ADMIN"), tenant.id, "Fraud");
  await page.getByRole("button", { name: en.properties.approve }).click();
  await page.getByText(en.errors.PERSON_SWITCHED_OFF).waitFor();
  await page.goto(page.url());
  expect(await page.getByText("Asking tenant").count()).toBe(0);
});
