import type { MetadataRoute } from "next";
import { expect, inject, test } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { person } from "../integration/world";
import { visit } from "./visit";

const appUrl = inject("appUrl");

test("the app can be put on a home screen, in both languages", async () => {
  for (const [locale, { brand }] of [["en", en], ["ar", ar]] as const) {
    const page = await visit(null, "", { locale });
    // What the browser itself reads from the page.
    const cdp = await page.context().newCDPSession(page);
    const { url, errors, data } = await cdp.send("Page.getAppManifest");
    expect(url).toBe(`${appUrl}/${locale}/manifest.webmanifest`);
    expect(errors).toEqual([]);
    const manifest = JSON.parse(data!) as MetadataRoute.Manifest;
    expect(manifest).toMatchObject({ name: brand.name, lang: locale, start_url: `/${locale}/dashboard`, scope: "/", display: "standalone" });

    const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
    for (const { src, sizes } of [...manifest.icons!, { src: apple!, sizes: "180x180" }]) {
      const response = await fetch(new URL(src, appUrl));
      expect(response.headers.get("content-type"), src).toBe("image/png");
      // A PNG says its width and height right at the start.
      const picture = new DataView(await response.arrayBuffer());
      expect(`${picture.getUint32(16)}x${picture.getUint32(20)}`, src).toBe(sizes);
    }
  }
  expect((await fetch(`${appUrl}/fr/manifest.webmanifest`)).status).toBe(404);
});

test("it opens with the home page, or with the login that leads there", async () => {
  const guest = await visit(null, "/dashboard");
  await guest.waitForURL(/\/en\/login/);
  const owner = await visit(await person("OWNER"), "/dashboard");
  expect(new URL(owner.url()).pathname).toBe("/en/dashboard");
});
