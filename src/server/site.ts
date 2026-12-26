import { getLocale } from "next-intl/server";
import type { Metadata } from "next";
import { routing } from "@/i18n/routing";

/** The address people open. Without the setting, Next.js uses the address that Vercel gave the app. */
export const siteAddress = () => (process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL) : undefined);

/** The pages that search engines should show. The others are for people who are logged in, or who got a link. */
export const publicPages = ["", "/login", "/register"] as const;

/** One of the public pages in every language. "x-default" is for people who read neither. */
export const languagesOf = (page: (typeof publicPages)[number]) => ({
  ...Object.fromEntries(routing.locales.map((locale) => [locale, `/${locale}${page}`])),
  "x-default": `/en${page}`,
});

/** Tells search engines that "/login?next=..." is the login page, and where the other language is. */
export async function searchable(page: (typeof publicPages)[number]): Promise<Metadata["alternates"]> {
  return { canonical: `/${await getLocale()}${page}`, languages: languagesOf(page) };
}
