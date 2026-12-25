import { expect, test } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { home } from "../integration/world";
import { visit } from "./visit";

// Null characters, which the database refuses, and percent signs without a character behind them.
const broken = ["/properties/%00", "/requests/a%00b", "/requests?unit=%00", "/requests/new?unit=%00", "/workers?category=%00", "/join/%E0%A4%A", "/properties/%E0%A4%A", "/%E0%A4%A"];

test.concurrent.for(broken)("%s: this page does not exist", async (address) => {
  const { owner } = await home();
  const page = await visit(owner, address);
  await page.getByRole("heading", { level: 1, name: en.problems.notFound }).waitFor();
  expect((await page.request.get(page.url())).status()).toBe(404);
});

test("a broken address answers in its own language", async () => {
  const start = await visit(null, "?unit=%00");
  await start.getByRole("heading", { level: 1, name: en.problems.notFound }).waitFor();
  const page = await visit(null, "/join/%E0%A4%A", { locale: "ar" });
  await page.getByRole("heading", { level: 1, name: ar.problems.notFound }).waitFor();
  expect(await page.locator("html").getAttribute("dir")).toBe("rtl");
});

test("an address with a percent sign in its question still works", async () => {
  const page = await visit(null, "/login?next=100%");
  await page.getByRole("heading", { level: 1, name: en.auth.logInTitle }).waitFor();
});
