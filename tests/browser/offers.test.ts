import { expect, test } from "vitest";
import { dateInput, formatDate } from "@/domain/dates";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { awardOffer } from "@/server/services/tenders";
import { days, repair } from "../integration/world";
import { sentence, visit } from "./visit";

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

test("a visit day that has passed is marked for the owner, the worker, and on the job", async () => {
  const { owner, plumber, request, tenderId, offerId } = await repair("offered");
  const yesterday = `${formatDate(days(-1), "en")} (passed)`;
  await db.offer.update({ where: { id: offerId }, data: { proposedDate: days(-1) } });

  const owning = await visit(owner, `/requests/${request.id}`);
  await owning.getByText(yesterday).waitFor();
  await owning.getByText(en.tender.dayPassed).waitFor();

  const working = await visit(plumber, `/tenders/${tenderId}`);
  await working.getByText(en.tenders.dayPassed).waitFor();
  await working.getByLabel(en.tenders.proposedDate).fill(dateInput(days(400)));
  await working.getByRole("button", { name: en.tenders.update }).click();
  await working.getByText(en.errors.DATE_TOO_FAR).waitFor();

  await awardOffer(owner, offerId, 1);
  await db.workOrder.updateMany({ where: { requestId: request.id }, data: { schedule: days(-1).toISOString() } });
  await owning.reload();
  await owning.getByText(yesterday).waitFor();
  await owning.getByRole("heading", { name: sentence("Plumber has not started yet") }).waitFor();
  // The next step says what to do about it. The same advice twice would only be longer.
  expect(await owning.getByText(en.request.dayPassed).count()).toBe(0);
  await working.goto(working.url().replace(/tenders.*/, `requests/${request.id}`));
  await working.getByText(en.request.dayPassed).waitFor();
});

test("a worker writes a price the way they are used to, and one that could mean two prices is explained", async () => {
  const { plumber, tenderId } = await repair("offers");
  const page = await visit(plumber, `/tenders/${tenderId}`, { locale: "ar", width: 390 });
  const price = page.getByLabel(ar.tenders.total);
  const send = page.getByRole("button", { name: ar.tenders.send });
  await page.getByLabel(ar.tenders.scope).fill("تبديل السيفون");
  await price.fill("1.500");
  await send.click();
  await page.getByText(ar.errors.INVALID_PRICE).waitFor();
  await price.fill("1 500,50 شيكل");
  await send.click();
  await page.getByText(ar.success.offerSent).waitFor();
  expect((await db.offer.findFirstOrThrow({ where: { procurementId: tenderId } })).totalAgorot).toBe(150_050);
});
