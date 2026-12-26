import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { submitProfile } from "@/server/services/workers";
import { person, region, trade, worker } from "../integration/world";
import { sentence, visit } from "./visit";

test("an administrator sees what is new in a changed profile, and the decision is in the history", async () => {
  const boss = await person("SUPER_ADMIN", "Careful admin");
  const { id: categoryId } = await trade();
  const viewer = await worker(categoryId, "Learned more");
  await submitProfile(viewer, { bio: "Now also heating", yearsOfExperience: 10, categoryIds: [categoryId], areaIds: [await region()] });

  const page = await visit(boss, "/reviews");
  const card = page.locator(`[id="${viewer.id}"]`);
  await card.getByText(en.reviews.updateMarked).waitFor();
  await card.getByText("Now also heating").waitFor();
  // Only the text is new, so only the text has an earlier version.
  expect(await card.getByText(en.reviews.before, { exact: true }).count()).toBe(1);
  await card.getByText("Ten years of plumbing").waitFor();

  await card.getByRole("button", { name: en.reviews.return }).click();
  const form = page.getByRole("dialog", { name: sentence(en.reviews.returnTitle.replace("{name}", "Learned more")) });
  await form.getByLabel(en.reviews.reason).fill("Which licence?");
  await form.getByRole("button", { name: en.reviews.return }).click();
  await page.getByText(en.success.profileReturned).waitFor();

  await page.goto(page.url().replace("/reviews", `/people/${viewer.id}`));
  const latest = page.locator("li", { hasText: en.people.decisions.PROFILE_RETURNED });
  await latest.getByText("Which licence?", { exact: true }).waitFor();
  await latest.getByText("Careful admin").waitFor();
  await page.getByText(en.people.decisions.PROFILE_APPROVED).waitFor();
});
