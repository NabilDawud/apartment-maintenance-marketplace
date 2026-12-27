import { globSync, readFileSync } from "node:fs";
import { ProfileStatus, RequestStatus, Role } from "@prisma/client";
import { createTranslator } from "next-intl";
import { describe, expect, test } from "vitest";
import { errorCodes } from "@/domain/errors";
import { notificationKeys, notificationPath } from "@/domain/notifications";
import { stages } from "@/domain/request-flow";
import { successCodes } from "@/domain/results";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { personEvents, requestEvents } from "@/server/events";

type Tree = { [key: string]: string | Tree };

function flat(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) => (typeof value === "string" ? [[prefix + key, value] as [string, string]] : flat(value, `${prefix}${key}.`)));
}

const all = { ar: flat(ar), en: flat(en) };

/** The texts that no file names, by their whole key or, next to `useTranslations("home")`, by the rest of it. */
function unusedTexts(keys: string[]) {
  const files = globSync("src/**/*.{ts,tsx}").map((file) => {
    const code = readFileSync(file, "utf8");
    const names = new Set([...code.matchAll(/["'`]([\w.]+)["'`]/g)].map((match) => match[1]));
    // `start${role}` can be any text whose key begins with "start".
    const patterns = [...code.matchAll(/`([^`]*\$\{[^`]*)`/g)]
      .map((match) => match[1].split(/\$\{[^}]*\}/))
      .filter((parts) => parts.some(Boolean) && parts.every((part) => /^[\w.]*$/.test(part)))
      .map((parts) => new RegExp(`^${parts.map((part) => part.replaceAll(".", "\\.")).join("\\w+")}$`));
    const spaces = [...code.matchAll(/Translations\((?:\{[^}]*namespace: )?"([\w.]+)"/g)].map((match) => match[1]);
    return { spaces, names: (key: string) => names.has(key) || patterns.some((pattern) => pattern.test(key)) };
  });
  return keys.filter(
    (key) =>
      !files.some(({ spaces, names }) => {
        // A file that gets its translator from another one can mean every part of the texts.
        const rests = [...key.matchAll(/\./g)].filter(({ index }) => !spaces.length || spaces.includes(key.slice(0, index))).map(({ index }) => key.slice(index + 1));
        return [key, ...rests].some(names);
      }),
  );
}
const variables = (text: string) => [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((match) => match[1]))].sort();

describe("translations", () => {
  test("both languages have the same texts with the same values", () => {
    expect(all.ar.map(([key]) => key).sort()).toEqual(all.en.map(([key]) => key).sort());
    const arabic = new Map(all.ar);
    for (const [key, text] of all.en) expect([key, variables(arabic.get(key)!)]).toEqual([key, variables(text)]);
  });

  test("no text is empty, and Arabic texts are in Arabic", () => {
    for (const [key, text] of [...all.ar, ...all.en]) expect(text.trim(), key).not.toBe("");
    for (const [key, text] of all.ar) if (key !== "ui.otherLanguage") expect(text, key).toMatch(/[\u0600-\u06ff]/);
    for (const [key, text] of all.en) if (key !== "ui.otherLanguage") expect(text, key).not.toMatch(/[\u0600-\u06ff]/);
  });

  test("every text can be shown for any count, with Latin digits", () => {
    for (const locale of ["ar", "en"] as const) {
      const t = createTranslator({ locale, messages: (locale === "ar" ? ar : en) as typeof en, onError: (error) => { throw error; } });
      for (const [key, text] of all[locale]) {
        for (const count of [0, 1, 2, 3, 11, 100]) {
          const values = Object.fromEntries(variables(text).map((name) => [name, name === "count" ? count : name === "decision" ? "APPROVED" : "x"]));
          const shown = t(key as "ui.save", values as never);
          expect(shown, key).not.toMatch(/[{}#٠-٩]/);
        }
      }
    }
  });

  test("Arabic counts use every plural form", () => {
    for (const [key, text] of all.ar) if (text.includes(", plural,")) for (const form of ["one", "two", "few", "many", "other"]) expect(text, key).toContain(`${form} {`);
  });

  test("everything the app can say has a text", () => {
    const has = (names: readonly string[], texts: object) => expect(Object.keys(texts)).toEqual(expect.arrayContaining([...names]));
    has(errorCodes, en.errors);
    has(successCodes, en.success);
    has(notificationKeys, en.notifications.text);
    has(Object.values(RequestStatus), en.status);
    has(Object.values(Role), en.roles);
    has(Object.values(ProfileStatus), en.profile);
    has(requestEvents, en.events);
    has(personEvents, en.people.decisions);
    has(stages, en.stages);
    has(Object.keys(en.steps.action), en.steps.mine);
    has(Object.keys(en.steps.action), en.steps.other);
  });

  test("every text is used somewhere", () => {
    expect(unusedTexts(all.en.map(([key]) => key))).toEqual([]);
    expect(unusedTexts(["home.forgotten", "home.nothing"])).toEqual(["home.forgotten"]);
  });

  test("every notification opens a page of the app", () => {
    for (const key of notificationKeys) expect(notificationPath(key, "id", {})).toMatch(/^\/(requests|tenders|properties|reviews|profile)/);
    expect(notificationPath("offerMessageReceived", "id", { tenderId: "t" })).toBe("/tenders/t");
    expect(notificationPath("offerMessageReceived", "id", { requestId: "r" })).toBe("/requests/r");
  });
});
