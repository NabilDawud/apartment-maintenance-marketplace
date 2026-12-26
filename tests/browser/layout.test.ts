import { beforeAll, describe, expect, test } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { layoutProblems } from "./layout";
import { town, type Town } from "./town";
import { visit } from "./visit";

const pages: [who: keyof Town["people"] | null, path: string][] = [
  [null, "/"],
  [null, "/login"],
  [null, "/register"],
  [null, "/join/{code}"],
  [null, "/forgot-password"],
  [null, "/reset-password/{link}"],
  [null, "/reset-password/used"],
  [null, "/confirm-email/{emailLink}"],
  [null, "/confirm-email/used"],
  [null, "/nowhere"],
  ["owner", "/dashboard"],
  ["owner", "/properties"],
  ["owner", "/properties/new"],
  ["owner", "/properties/{olive}"],
  ["owner", "/properties/{hope}"],
  ["owner", "/requests"],
  ["owner", "/requests/{reported}"],
  ["owner", "/requests/{offered}"],
  ["owner", "/requests/{replaced}"],
  ["owner", "/requests/{unrated}"],
  ["owner", "/requests/{left}"],
  ["owner", "/requests/{checking}"],
  ["owner", "/requests/{running}"],
  ["owner", "/requests/{twice}"],
  ["owner", "/requests/new"],
  ["owner", "/requests?building={olive}"],
  ["owner", "/requests/{stairs}"],
  ["owner", "/requests/{lift}"],
  ["owner", "/workers/{worker}"],
  ["owner", "/account"],
  ["landlord", "/dashboard"],
  ["landlord", "/properties"],
  ["landlord", "/requests/{planned}"],
  ["tenant", "/dashboard"],
  ["tenant", "/properties"],
  ["tenant", "/requests/new"],
  ["tenant", "/requests/{waiting}"],
  ["tenant", "/workers"],
  ["worker", "/dashboard"],
  ["worker", "/tenders"],
  ["worker", "/tenders/{invited}"],
  ["worker", "/tenders/{tender}"],
  ["worker", "/tenders/{lost}"],
  ["former", "/dashboard"],
  ["next", "/requests/new"],
  ["former", "/requests/{checking}"],
  ["worker", "/requests/{planned}"],
  ["worker", "/requests/{running}"],
  ["electrician", "/requests/{vacant}"],
  ["electrician", "/requests/{lift}"],
  ["worker", "/profile"],
  ["worker", "/notifications"],
  ["admin", "/dashboard"],
  ["admin", "/reviews"],
  ["admin", "/requests/{finished}"],
  ["admin", "/requests/{waiting}"],
  ["admin", "/people"],
  ["admin", "/people?show=stopped"],
  ["admin", "/people/{stopped}"],
  ["admin", "/people/{rated}"],
  ["admin", "/people/{owner}"],
  ["admin", "/workers/{worker}"],
];

describe.concurrent.for(["en", "ar"] as const)("%s, from small phones to laptops", (locale) => {
  let place: Town;
  beforeAll(async () => void (place = await town()));

  test.for(pages)("%s %s: no broken words, and nothing touches or leaves its box", async ([who, path]) => {
    const address = path.replace(/\{(\w+)\}/, (_, name: keyof Town["ids"]) => place.ids[name]);
    const page = await visit(who && place.people[who], address, { locale });
    expect((await layoutProblems(page)).join("\n")).toBe("");
    await page.context().close();
  });

  test("the heading of the home page keeps its width beside three buildings", async () => {
    const page = await visit(place.people.owner, "/dashboard", { locale, width: 1180 });
    const lines = await page.locator("h1").evaluate((heading) => heading.clientHeight / Number.parseFloat(getComputedStyle(heading).lineHeight));
    expect(Math.round(lines)).toBeLessThanOrEqual(2);
    await page.context().close();
  });

  test.for(["owner", "tenant", "worker", "admin"] as const)("%s: the menu at the bottom of a phone keeps its words whole in large text", async (who) => {
    const page = await visit(place.people[who], "/account", { locale });
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    const menu = Object.values((locale === "ar" ? ar : en).nav);
    expect((await layoutProblems(page, [320, 360, 390])).filter((problem) => menu.some((label) => problem.includes(`broken in “${label}”`)))).toEqual([]);
    await page.context().close();
  });
});

test("a new size applies at once for people who asked for less motion", async () => {
  const page = await visit(null, "/login");
  const moving = await page.evaluate(async () => {
    document.documentElement.style.fontSize = "200%";
    let most = 0;
    for (let frame = 0; frame < 6; frame++) {
      await new Promise(requestAnimationFrame);
      most = Math.max(most, document.getAnimations().length);
    }
    return most;
  });
  expect(moving).toBe(0);
});
