import type { Page } from "playwright";
import { expect, inject, test } from "vitest";
import { appPages } from "@/domain/account";
import en from "@/messages/en.json";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { home, person } from "../integration/world";
import { visit } from "./visit";

const url = (path: string) => `${inject("appUrl")}/en${path}`;
const loginFor = (path: string) => url(`/login?next=${encodeURIComponent(path)}`);
/** What happens after 30 days: the browser still has its cookie, but the login has ended. */
const endLogin = (userId: string) => db.session.deleteMany({ where: { userId } });

test("without a login, every page leads to the login page and says where to go back to", async () => {
  const page = await visit(null, "/login");
  for (const name of appPages) {
    await page.goto(url(`/${name}?a=1&b=2`));
    expect(page.url()).toBe(name === "dashboard" ? url("/login?next=%2Fdashboard%3Fa%3D1%26b%3D2") : loginFor(`/${name}?a=1&b=2`));
  }
  await page.goto(url("/dashboard"));
  expect(page.url()).toBe(url("/login"));
});

async function logIn(page: Page, email: string, password: string) {
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByLabel(en.auth.password, { exact: true }).fill(password);
  await page.getByRole("button", { name: en.auth.logIn }).click();
}

test("when the login has ended, a link and the menu lead back after logging in", async () => {
  const { owner, unit } = await home();
  const password = "correct horse battery";
  const { password: hashing, internalAdapter } = await auth.$context;
  await internalAdapter.createAccount({ userId: owner.id, accountId: owner.id, providerId: "credential", password: await hashing.hash(password) });
  const page = await visit(owner, "/dashboard");
  await endLogin(owner.id);

  const filtered = `/requests?unit=${unit.id}`;
  await page.goto(url(filtered));
  expect(page.url()).toBe(loginFor(filtered));
  await logIn(page, owner.email, password);
  await page.waitForURL(url(filtered));

  await endLogin(owner.id);
  await page.getByRole("link", { name: en.nav.workers }).first().click();
  await page.waitForURL(loginFor("/workers"));
});

test("when the login ends while a form is open, its link keeps the chosen unit", async () => {
  const { owner, secondUnit } = await home();
  const path = `/requests/new?unit=${secondUnit.id}`;
  const page = await visit(owner, path);
  await endLogin(owner.id);
  await page.getByRole("button", { name: en.report.send }).click();
  const link = page.getByRole("alert").getByRole("link", { name: en.nav.logIn });
  expect(await link.getAttribute("href")).toBe(`/en/login?next=${encodeURIComponent(path)}`);
  await link.click();
  await page.waitForURL(loginFor(path));
});

test("an address that leads elsewhere is not a way back", async () => {
  const page = await visit(await person("TENANT"), "/login?next=//elsewhere.test");
  expect(page.url()).toBe(url("/dashboard"));
});
