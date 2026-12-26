import { hasLocale } from "next-intl";
import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["ar", "en"],
  defaultLocale: "ar",
  localePrefix: "always",
});

export type Locale = (typeof routing.locales)[number];

/** The language in the first part of an address. Arabic when there is something else. */
export const languageOf = (part: string | undefined): Locale => (hasLocale(routing.locales, part) ? part : routing.defaultLocale);
