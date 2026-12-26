import { betterAuth } from "better-auth";
import { testUtils } from "better-auth/plugins";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, inject } from "vitest";
import type { Viewer } from "@/server/access";
import { authOptions } from "@/server/auth";

const login = betterAuth({ ...authOptions, plugins: [testUtils()] });

let browser: Browser;
beforeAll(async () => void (browser = await chromium.launch()));
afterAll(() => browser?.close());

/** Finds a sentence with names in it. The app puts invisible marks around them, see `isolate`. */
export const sentence = (text: string) => new RegExp([...text].map((letter) => letter.replace(/[.*+?^${}()|[\]\\]/, "\\$&")).join("[\u2068\u2069]*"));

/** What the browser of this person gets from a new login. */
export const loginOf = async (viewer: Viewer) => (await login.$context).test.getCookies({ userId: viewer.id });

type Options = { locale?: "ar" | "en"; width?: number; height?: number };

/** Opens a page of the app as this person, or as someone who is not signed in. */
export async function visit(viewer: Viewer | null, path: string, { locale = "en", width = 1280, height = 800 }: Options = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
  if (viewer) await context.addCookies(await loginOf(viewer));
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.setDefaultNavigationTimeout(30_000);
  await page.goto(`${inject("appUrl")}/${locale}${path}`);
  return page;
}
