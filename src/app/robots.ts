import type { MetadataRoute } from "next";
import { appPages } from "@/domain/account";
import { routing } from "@/i18n/routing";
import { siteAddress } from "@/server/site";

// The address of the site is a setting of the server, not of the build.
export const dynamic = "force-dynamic";

/** Keeps search engines out of the pages behind the login, which would only send them to the login page. */
export default function robots(): MetadataRoute.Robots {
  const site = siteAddress();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", ...routing.locales.flatMap((locale) => appPages.map((page) => `/${locale}/${page}`))] },
    sitemap: site && new URL("/sitemap.xml", site).href,
  };
}
