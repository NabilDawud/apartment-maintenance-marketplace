import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { submitOffer } from "@/server/services/offers";
import { awardOffer, changeTender } from "@/server/services/tenders";
import { days, offer, repair, worker } from "../integration/world";
import { sentence, visit } from "./visit";

test("a worker who does not come: the owner sees it, replaces them, and chooses another offer", async () => {
  const { owner, plumber, category, request, tenderId, offerId } = await repair("offered");
  const second = await worker(category.id, "Second");
  await changeTender(owner, tenderId, { workerIds: [second.id], openToAll: false, deadline: null });
  await submitOffer(second, tenderId, offer({ totalAgorot: 20_000 }));
  await awardOffer(owner, offerId, 1);
  await db.workOrder.updateMany({ where: { requestId: request.id }, data: { schedule: days(-1).toISOString() } });

  const owning = await visit(owner, "/dashboard");
  await owning.getByRole("heading", { name: "1 thing is waiting for you" }).waitFor();
  await owning.getByRole("link", { name: sentence("Plumber has not started yet") }).click();
  await owning.getByRole("heading", { name: sentence("Plumber has not started yet") }).waitFor();
  await owning.getByRole("button", { name: en.request.takeBack }).click();
  const dialog = owning.getByRole("dialog", { name: sentence("Replace Plumber?") });
  await dialog.getByRole("button", { name: en.request.takeBack }).click();
  await dialog.getByText(en.errors.REQUIRED).waitFor();
  await dialog.getByLabel(en.request.reason).fill("Nobody came on Tuesday");
  await dialog.getByRole("button", { name: en.request.takeBack }).click();
  await owning.getByText(en.success.jobTakenBack).waitFor();
  await owning.getByRole("heading", { name: "1 offer arrived: ₪200.00" }).waitFor();
  await owning.getByText(en.events.JOB_TAKEN_BACK).waitFor();

  // The earlier worker still has the link to the job. It leads to what happened.
  const working = await visit(plumber, `/requests/${request.id}`);
  await working.getByRole("heading", { name: en.tenders.takenBack }).waitFor();
  await working.getByText("Nobody came on Tuesday").waitFor();
  expect(new URL(working.url()).pathname).toBe(`/en/tenders/${tenderId}`);

  await owning.getByRole("button", { name: en.tender.choose }).click();
  await owning.getByRole("button", { name: sentence("Choose Second") }).click();
  await owning.getByRole("heading", { name: sentence("Second was chosen and starts soon") }).waitFor();
});

test("a worker who can't come gives the job back", async () => {
  const { owner, plumber, request } = await repair("chosen");
  const working = await visit(plumber, `/requests/${request.id}`);
  await working.getByRole("button", { name: en.request.giveBack }).click();
  const dialog = working.getByRole("dialog", { name: en.request.giveBackTitle });
  await dialog.getByLabel(en.request.reason).fill("My car broke down");
  await dialog.getByRole("button", { name: en.request.giveBack }).click();
  await working.getByRole("heading", { name: en.tenders.givenBack }).waitFor();

  const owning = await visit(owner, `/requests/${request.id}`);
  await owning.getByRole("heading", { name: en.steps.mine.findWorker }).waitFor();
  await owning.getByText("My car broke down").waitFor();
  await owning.getByRole("button", { name: en.tender.ask }).waitFor();
});
