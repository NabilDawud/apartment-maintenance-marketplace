import { randomUUID } from "node:crypto";
import { expect, inject, test, vi } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { linkIn, type Mail } from "../integration/mailbox";
import { sentence, visit } from "./visit";

const mailUrl = inject("mailUrl");

async function mailTo(email: string) {
  return vi.waitFor(async () => {
    const found = ((await (await fetch(mailUrl)).json()) as Mail[]).findLast(({ to }) => to === email);
    expect(found).toBeDefined();
    return found!;
  }, 10_000);
}

test.skipIf(!mailUrl)("a typing mistake in the address is corrected", async () => {
  const [wrong, right] = [`${randomUUID()}@example.test`, `${randomUUID()}@example.test`];
  const page = await visit(null, "/register?role=tenant");
  await page.getByLabel(en.auth.name).fill("Lina");
  await page.getByLabel(en.auth.email).fill(wrong);
  await page.getByLabel(en.auth.password, { exact: true }).fill("a-good-password");
  await page.getByRole("button", { name: en.auth.register }).click();
  await page.waitForURL(/dashboard/);
  await page.goto(new URL("/en/account", page.url()).href);
  await page.getByText(en.account.notConfirmed).waitFor();
  await page.getByRole("button", { name: en.account.sendLink }).click();
  await page.getByText(sentence(en.account.sentTo.replace("{email}", wrong))).waitFor();
  await page.getByRole("button", { name: en.account.sendAgain }).waitFor();

  await page.getByRole("button", { name: en.account.changeEmail }).click();
  const form = page.getByRole("dialog", { name: en.account.changeEmail });
  await form.getByLabel(en.account.newEmail).fill(right);
  await form.getByLabel(en.account.currentPassword, { exact: true }).fill("not-my-password");
  await form.getByRole("button", { name: en.account.sendToNew }).click();
  await form.getByText(en.auth.errors.INVALID_PASSWORD).waitFor();
  await form.getByLabel(en.account.currentPassword, { exact: true }).fill("a-good-password");
  await form.getByRole("button", { name: en.account.sendToNew }).click();
  await form.waitFor({ state: "hidden" });
  await page.getByText(sentence(en.account.sentTo.replace("{email}", right))).waitFor();

  // The mail is opened on another device, where nobody is logged in.
  const other = await visit(null, "/login");
  const link = linkIn(await mailTo(right));
  await other.goto(link);
  await other.getByRole("heading", { level: 1, name: en.auth.confirmTitle }).waitFor();
  await other.getByRole("button", { name: en.auth.confirm }).click();
  await other.getByRole("heading", { level: 1, name: en.auth.confirmDone }).waitFor();
  expect(await other.evaluate(() => document.activeElement?.id)).toBe("content");
  await other.goto(link);
  await other.getByRole("heading", { level: 1, name: en.auth.deadLink }).waitFor();

  await page.reload();
  await page.getByText(en.account.confirmed, { exact: true }).waitFor();
  await page.getByText(right).first().waitFor();
  expect(await page.getByRole("button", { name: en.account.sendLink }).count()).toBe(0);
});

test.skipIf(!mailUrl)("a link that no longer works says so in Arabic too", async () => {
  const page = await visit(null, "/confirm-email/nothing", { locale: "ar" });
  await page.getByRole("heading", { level: 1, name: ar.auth.deadLink }).waitFor();
  await page.getByText(ar.auth.deadConfirmText).waitFor();
});
