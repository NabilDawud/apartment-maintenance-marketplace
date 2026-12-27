import type { Page } from "playwright";
import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { home, repair } from "../integration/world";
import { visit } from "./visit";

/** A press on the page behind the window. */
const pressBeside = (page: Page) => page.mouse.click(5, 5);

test("a slip does not cost the text in a window, and leaving it with a button does", async () => {
  const { tenant, request } = await repair();
  const page = await visit(tenant, `/requests/${request.id}`);
  const dialog = page.getByRole("dialog", { name: en.request.cancelTitle });
  const reason = dialog.getByLabel(en.request.reason);
  const open = () => page.getByRole("button", { name: en.request.cancel, exact: true }).click();
  await open();
  await reason.fill("I repaired it myself");
  for (const slip of [() => pressBeside(page), () => page.keyboard.press("Escape")]) {
    await slip();
    await dialog.waitFor({ state: "hidden" });
    await open();
    expect(await reason.inputValue()).toBe("I repaired it myself");
  }
  for (const name of [en.ui.back, en.ui.close]) {
    await reason.fill("I repaired it myself");
    await dialog.getByRole("button", { name }).click();
    await dialog.waitFor({ state: "hidden" });
    await open();
    expect(await reason.inputValue(), name).toBe("");
  }
});

test("a window with saved values shows them again after it was left", async () => {
  const { owner, building } = await home();
  const page = await visit(owner, `/properties/${building.id}`);
  const dialog = page.getByRole("dialog", { name: en.properties.editTitle });
  const name = dialog.getByLabel(en.properties.name);
  const open = () => page.getByRole("button", { name: en.properties.edit, exact: true }).click();
  await open();
  await name.fill("Olive House");
  await pressBeside(page);
  await open();
  expect(await name.inputValue()).toBe("Olive House");
  await dialog.getByRole("button", { name: en.ui.back }).click();
  await open();
  expect(await name.inputValue()).toBe("Olive Tower");
  await name.fill("Olive House");
  await dialog.getByRole("button", { name: en.ui.save }).click();
  await page.getByRole("heading", { level: 1, name: "Olive House" }).waitFor();
  await open();
  expect(await name.inputValue()).toBe("Olive House");
  expect(await dialog.getByLabel(en.properties.region).getAttribute("aria-required")).toBe("true");
});

test("“Copied” appears only when the browser copied", async () => {
  const { owner, building } = await home();
  const page = await visit(owner, `/properties/${building.id}`);
  const press = () => page.getByRole("button", { name: new RegExp(`^${en.properties.copyCode}`) }).first().click();
  for (const [isAllowed, message] of [
    [false, en.ui.notCopied],
    [true, en.ui.copied],
  ] as const) {
    await page.evaluate((allowed) => {
      navigator.clipboard.writeText = () => Promise.reject(new Error("refused"));
      document.execCommand = () => allowed;
    }, isAllowed);
    await press();
    await page.getByRole("status").getByText(message, { exact: true }).waitFor();
  }
});

test("people who hear the login page learn that it is being sent, and what the button for the password does", async () => {
  const page = await visit(null, "/login");
  await page.getByLabel(en.auth.password, { exact: true }).fill("wrong password");
  await page.getByRole("button", { name: en.ui.showPassword }).click();
  const hide = page.getByRole("button", { name: en.ui.hidePassword });
  await hide.waitFor();
  expect(await hide.getAttribute("aria-pressed")).toBeNull();
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/auth/sign-in/email", async (route) => {
    await held;
    await route.continue();
  });
  const sending = page.getByRole("status").getByText(en.ui.sending);
  expect(await sending.count()).toBe(0);
  await page.getByLabel(en.auth.email).fill("nobody@example.test");
  await page.keyboard.press("Enter");
  await sending.waitFor({ state: "attached" });
  answer();
  await page.getByRole("alert").getByText(en.auth.errors.INVALID_EMAIL_OR_PASSWORD).waitFor();
  expect(await sending.count()).toBe(0);
});
