import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { appPages, loginPath } from "@/domain/account";

test("the proxy knows every page for people who are logged in", () => {
  const folder = fileURLToPath(new URL("../../src/app/[locale]/(app)", import.meta.url));
  const folders = readdirSync(folder, { withFileTypes: true }).filter((item) => item.isDirectory());
  expect([...appPages].sort()).toEqual(folders.map(({ name }) => name).sort());
});

test("the login page keeps the whole address of a page of this app, and nothing else", () => {
  expect(loginPath("/requests?view=finished&page=2")).toBe("/login?next=%2Frequests%3Fview%3Dfinished%26page%3D2");
  for (const back of [null, undefined, "", "/dashboard", "//elsewhere.test", "https://elsewhere.test", "/\\elsewhere.test"]) expect(loginPath(back)).toBe("/login");
});
