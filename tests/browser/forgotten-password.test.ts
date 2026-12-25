import { randomUUID } from "node:crypto";
import { expect, inject, test, vi } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { linkIn, type Mail } from "../integration/mailbox";
import { sentence, visit } from "./visit";

const mailUrl = inject("mailUrl");

async function mailTo(email: string) {
  return vi.waitFor(async () => {
    const mails = (await (await fetch(mailUrl)).json()) as Mail[];
    const found = mails.find(({ to }) => to === email);
    expect(found).toBeDefined();
    return found!;
  }, 10_000);
}

test.skipIf(!mailUrl)("from “Forgot your password?” to a new password", async () => {
  const email = `${randomUUID()}@example.test`;
  const start = await visit(null, "/register?role=tenant");
  await start.getByLabel(en.auth.name).fill("Lina");
  await start.getByLabel(en.auth.email).fill(email);
  await start.getByLabel(en.auth.password, { exact: true }).fill("a-good-password");
  await start.getByRole("button", { name: en.auth.register }).click();
  await start.waitForURL(/dashboard/);

  // On another device, where nobody is logged in.
  const page = await visit(null, "/login");
  await page.getByRole("link", { name: en.auth.forgot }).click();
  await page.getByRole("heading", { level: 1, name: en.auth.forgot }).waitFor();
  await page.getByLabel(en.auth.email).fill("lina");
  await page.getByRole("button", { name: en.auth.sendLink }).click();
  await page.getByText(en.auth.errors.INVALID_EMAIL).waitFor();
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByRole("button", { name: en.auth.sendLink }).click();
  await page.getByText(sentence(en.auth.sentText.replace("{email}", email))).waitFor();
  expect(await page.getByRole("heading", { level: 1 }).textContent()).toBe(en.auth.sent);
  // The form is gone, so the keyboard continues at the new heading.
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("content");

  await page.goto(linkIn(await mailTo(email)));
  await page.getByRole("heading", { level: 1, name: en.auth.resetTitle }).waitFor();
  await page.getByLabel(en.auth.newPassword, { exact: true }).fill("short");
  await page.getByRole("button", { name: en.auth.savePassword }).click();
  await page.getByText(en.auth.errors.PASSWORD_TOO_SHORT.replace("{min}", "8")).waitFor();
  await page.getByLabel(en.auth.newPassword, { exact: true }).fill("a-better-password");
  await page.getByRole("button", { name: en.auth.savePassword }).click();
  await page.getByRole("heading", { level: 1, name: en.auth.resetDone }).waitFor();

  await page.getByRole("link", { name: en.auth.logIn }).click();
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByLabel(en.auth.password, { exact: true }).fill("a-better-password");
  await page.getByRole("button", { name: en.auth.logIn }).click();
  await page.waitForURL(/dashboard/);

  // The first device is logged out, and the link in the mail is used up.
  await start.reload();
  await start.getByRole("heading", { level: 1, name: en.auth.logInTitle }).waitFor();
  await start.goto(linkIn(await mailTo(email)));
  await start.getByRole("heading", { level: 1, name: en.auth.deadLink }).waitFor();
  await start.getByRole("link", { name: en.auth.newLink }).click();
  await start.getByRole("heading", { level: 1, name: en.auth.forgot }).waitFor();
});

test("an address without an account gets the same page, in Arabic too", async () => {
  const page = await visit(null, "/forgot-password", { locale: "ar" });
  await page.getByLabel(ar.auth.email).fill("nobody@example.test");
  await page.getByRole("button", { name: ar.auth.sendLink }).click();
  await page.getByRole("heading", { level: 1, name: ar.auth.sent }).waitFor();
  await page.getByRole("button", { name: ar.auth.otherAddress }).click();
  await page.getByRole("heading", { level: 1, name: ar.auth.forgot }).waitFor();
  expect(await page.getByLabel(ar.auth.email).inputValue()).toBe("");
});
