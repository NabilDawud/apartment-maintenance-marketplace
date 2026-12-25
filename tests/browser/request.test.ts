import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { requestDetails } from "@/server/queries/requests";
import { awardOffer } from "@/server/services/tenders";
import { repair } from "../integration/world";
import { visit } from "./visit";

test("a comment is read by the people the form named, also when a worker is chosen in the meantime", async () => {
  const world = await repair("offered");
  const page = await visit(world.tenant, `/requests/${world.request.id}`);
  await page.getByText(en.request.commentReaders).waitFor();
  await awardOffer(world.owner, world.offerId, 1);

  await page.getByLabel(en.request.comment).fill("Is that a fair price?");
  await page.getByRole("button", { name: en.request.commentAction }).click();
  await page.getByRole("listitem").filter({ hasText: "Is that a fair price?" }).waitFor();

  expect(JSON.stringify(await requestDetails(world.owner, world.request.id))).toContain("Is that a fair price?");
  expect(JSON.stringify(await requestDetails(world.plumber, world.request.id))).not.toContain("Is that a fair price?");
});
