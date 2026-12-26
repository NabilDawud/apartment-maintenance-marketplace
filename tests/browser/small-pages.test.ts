import type { Page } from "playwright";
import { expect, inject, test } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { home } from "../integration/world";
import { visit } from "./visit";

const appUrl = inject("appUrl");
const texts = { en, ar };

/** The browser writes the title a moment after the page. */
const hasTitle = (page: Page, title: string) => page.waitForFunction((wanted) => document.title === wanted, title);

test.concurrent.for([
  ["en", "/en/nowhere"],
  ["ar", "/ar/nowhere"],
  ["en", "/en/a/b/c"],
  ["en", "/en/x.txt"],
  ["ar", "/ar/x.txt"],
  // Without a language, people get Arabic.
  ["ar", "/x.txt"],
  ["ar", "/x.php/login"],
  ["ar", "/a/b.c"],
] as const)("%s: %s does not exist, and the page says so in its title and leads on", async ([locale, address]) => {
  const { problems, brand, ui } = texts[locale];
  const page = await visit(null, "/login");
  const answer = await page.goto(appUrl + address);
  expect(answer!.status()).toBe(404);
  await page.getByRole("heading", { level: 1, name: problems.notFound }).waitFor();
  await hasTitle(page, `${problems.notFound} | ${brand.name}`);
  expect(await page.locator("html").getAttribute("lang")).toBe(locale);
  await page.getByRole("link", { name: brand.name }).waitFor();
  await page.getByRole("link", { name: ui.otherLanguage }).waitFor();
  await page.getByRole("link", { name: problems.home }).click();
  await page.waitForURL(`${appUrl}/${locale}`);
});

test("something that is gone, or belongs to others, has the same title for people who are logged in", async () => {
  const { owner } = await home();
  const { building } = await home();
  for (const address of ["/requests/gone", `/properties/${building.id}`, "/nowhere"]) {
    const page = await visit(owner, address);
    await page.getByRole("heading", { level: 1, name: en.problems.notFound }).waitFor();
    await hasTitle(page, `${en.problems.notFound} | ${en.brand.name}`);
  }
});

test("a dead link from a mail says so in the title", async () => {
  for (const address of ["/reset-password/used", "/confirm-email/used"]) {
    const page = await visit(null, address);
    await page.getByRole("heading", { level: 1, name: en.auth.deadLink }).waitFor();
    expect(await page.title(), address).toBe(`${en.auth.deadLink} | ${en.brand.name}`);
  }
});

test("search engines find the public pages only", async () => {
  const robots = await (await fetch(`${appUrl}/robots.txt`)).text();
  for (const line of ["Disallow: /api/", "Disallow: /en/requests", "Disallow: /ar/account", `Sitemap: ${appUrl}/sitemap.xml`]) expect(robots.split("\n")).toContain(line);
  const map = await (await fetch(`${appUrl}/sitemap.xml`)).text();
  const addresses = [...map.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, address]) => address);
  expect(addresses).toEqual(["", "/login", "/register"].flatMap((path) => [`${appUrl}/ar${path}`, `${appUrl}/en${path}`]));
  for (const address of addresses) {
    const page = await visit(null, `${address.slice(appUrl.length + 3)}?next=%2Frequests`, { locale: address.startsWith(`${appUrl}/ar`) ? "ar" : "en" });
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe(address);
    expect(await page.locator('meta[name="robots"]').count()).toBe(0);
  }
  for (const path of ["/join/ABCD-2345", "/forgot-password", "/reset-password/used", "/confirm-email/used"]) {
    const page = await visit(null, path);
    expect(await page.locator('meta[name="robots"]').getAttribute("content"), path).toBe("noindex");
  }
});

test("a shared link shows a picture, the title of the page and a short text", async () => {
  for (const locale of ["en", "ar"] as const) {
    const { auth, brand } = texts[locale];
    const page = await visit(null, "/register", { locale });
    const meta = (name: string) => page.locator(`meta[property="og:${name}"]`).getAttribute("content");
    expect(await meta("title")).toBe(`${auth.register} | ${brand.name}`);
    expect(await meta("description")).toBe(brand.description);
    expect(await meta("image")).toBe(`${appUrl}/share-${locale}.png`);
    const response = await fetch((await meta("image"))!);
    expect(response.headers.get("content-type")).toBe("image/png");
    const picture = new DataView(await response.arrayBuffer());
    expect([String(picture.getUint32(16)), String(picture.getUint32(20))]).toEqual([await meta("image:width"), await meta("image:height")]);
  }
});
