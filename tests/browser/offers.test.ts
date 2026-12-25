import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { days, repair } from "../integration/world";
import { visit } from "./visit";

test("an expired offer: the owner reads why it can't be chosen, and the worker updates it", async () => {
  const { owner, plumber, request, offerId } = await repair("offered");
  await db.offer.update({ where: { id: offerId }, data: { validUntil: days(-1) } });

  const owning = await visit(owner, `/requests/${request.id}`);
  await owning.getByRole("heading", { name: "1 offer arrived, but it can’t be chosen now" }).waitFor();
  await owning.getByText(en.explain.OWNER.lapsedOffers).waitFor();
  await owning.getByText(en.tender.expired).waitFor();
  expect(await owning.getByRole("button", { name: en.tender.choose }).count()).toBe(0);

  const working = await visit(plumber, "/dashboard");
  await working.getByRole("heading", { name: "1 thing is waiting for you" }).waitFor();
  await working.getByRole("link", { name: "Your offer of ₪150.50 has expired" }).click();
  await working.getByText(en.tenders.expiredText).waitFor();
  await working.getByRole("button", { name: en.tenders.update }).click();
  await working.getByRole("heading", { name: "Your offer: ₪150.50" }).waitFor();

  await owning.reload();
  await owning.getByRole("button", { name: en.tender.choose }).waitFor();
});
