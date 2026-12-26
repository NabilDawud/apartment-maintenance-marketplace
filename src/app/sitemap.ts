import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { languagesOf, publicPages, siteAddress } from "@/server/site";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const site = siteAddress();
  if (!site) return [];
  const full = (path: string) => new URL(path, site).href;
  return publicPages.flatMap((page) => {
    const languages = Object.fromEntries(Object.entries(languagesOf(page)).map(([language, path]) => [language, full(path)]));
    return routing.locales.map((locale) => ({ url: full(`/${locale}${page}`), alternates: { languages } }));
  });
}
