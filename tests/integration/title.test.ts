import { expect, test } from "vitest";
import { db } from "@/server/db";
import { requestDetails } from "@/server/queries/requests";
import { tenderDetails, tendersFor } from "@/server/queries/tenders";
import { sendOfferMessage, submitOffer } from "@/server/services/offers";
import { createRequest } from "@/server/services/requests";
import { awardOffer, changeTender, closeTender, openTender } from "@/server/services/tenders";
import { takeBackJob } from "@/server/services/work";
import { offer, repair, worker } from "./world";

const written = "Leak at Samira's, flat 7, call 0599 000 000";
const cleaned = "Leak under a kitchen sink";

/** The tenant wrote a name and a number into the title. The owner took them out before asking. */
async function asked() {
  const world = await repair("reported");
  const { id: requestId } = await createRequest(world.tenant, { tenancyId: world.tenancy.id, categoryId: world.category.id, title: written, description: "It drips", urgency: "NORMAL" });
  const others = [await worker(world.category.id, "Second"), await worker(world.category.id, "Third")];
  await openTender(world.owner, { requestId, mode: "INVITED", workerIds: [world.plumber.id, others[0].id], title: cleaned, brief: "It drips", deadline: null });
  const { id: tenderId } = await db.procurement.findFirstOrThrow({ where: { requestId } });
  return { ...world, requestId, tenderId, others };
}

const titlesFor = async (workerId: string) =>
  (await db.notification.findMany({ where: { recipientId: workerId, messageKey: { not: "workerProfileReviewed" } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })).map(
    ({ messageKey, parameters }) => [messageKey, (parameters as { requestTitle: string }).requestTitle],
  );

test("workers read the title of the owner, on every page and in every notification, until they are chosen", async () => {
  const { owner, plumber, requestId, tenderId, others } = await asked();
  const [second, third] = others;
  expect((await tendersFor(plumber)).fresh).toMatchObject([{ id: tenderId, title: cleaned }]);
  expect(await tenderDetails(plumber, tenderId)).toMatchObject({ title: cleaned });

  await changeTender(owner, tenderId, { workerIds: [third.id], openToAll: false, deadline: null });
  for (const viewer of [plumber, second, third]) await submitOffer(viewer, tenderId, offer());
  const { id: offerId } = await db.offer.findFirstOrThrow({ where: { procurementId: tenderId, workerId: plumber.id } });
  await sendOfferMessage(owner, offerId, "When can you come?");
  await awardOffer(owner, offerId, 1);
  await takeBackJob(owner, requestId, "Nobody came");
  await closeTender(owner, tenderId);

  expect(await titlesFor(third.id)).toEqual(["tenderInvitationReceived", "offerNotSelected", "offerOpenAgain", "tenderClosed"].map((key) => [key, cleaned]));
  expect(await titlesFor(plumber.id)).toEqual([
    ["tenderInvitationReceived", cleaned],
    ["offerMessageReceived", cleaned],
    // The chosen worker gets the names and the address, and the request as it was reported.
    ["workOrderAwarded", written],
    ["jobTakenBack", cleaned],
  ]);
  expect(JSON.stringify([await tenderDetails(third, tenderId), await tenderDetails(plumber, tenderId)])).not.toContain("Samira");
});

test("the request keeps its title, and the next round starts with the texts of the last one", async () => {
  const { owner, tenant, plumber, requestId, tenderId } = await asked();
  await closeTender(owner, tenderId);
  expect(await requestDetails(owner, requestId)).toMatchObject({ title: written, description: "It drips", forWorkers: { title: cleaned, brief: "It drips" } });
  expect(await requestDetails(tenant, requestId)).toMatchObject({ title: written, forWorkers: null });
  expect(await tenderDetails(plumber, tenderId)).toMatchObject({ title: cleaned, result: "closed" });
});

test("a round from before owners could change the title shows the title of the request", async () => {
  const { owner, plumber, request, tenderId } = await repair("offers");
  await db.procurement.update({ where: { id: tenderId }, data: { title: null } });
  expect(await tenderDetails(plumber, tenderId)).toMatchObject({ title: request.title });
  await submitOffer(plumber, tenderId, offer());
  await closeTender(owner, tenderId);
  expect((await titlesFor(plumber.id)).at(-1)).toEqual(["tenderClosed", request.title]);
});
