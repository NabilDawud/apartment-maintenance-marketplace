import type { MetadataRoute } from "next";
import { getTranslations } from "next-intl/server";
import { routing, type Locale } from "@/i18n/routing";

export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }));

/** Lets people put the app on their home screen, in their language. iPhones show notifications only for such an app. */
export async function GET(_request: Request, { params }: RouteContext<"/[locale]/manifest.webmanifest">) {
  const locale = (await params).locale as Locale;
  const t = await getTranslations({ locale, namespace: "brand" });
  const manifest: MetadataRoute.Manifest = {
    id: `/${locale}`,
    name: t("name"),
    short_name: t("name"),
    description: t("description"),
    lang: locale,
    dir: locale === "ar" ? "rtl" : "ltr",
    start_url: `/${locale}/dashboard`,
    // Everything, so that the other language opens in the app too.
    scope: "/",
    display: "standalone",
    background_color: "#edf1f2",
    theme_color: "#1f4564",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      // Android cuts this one into the shape of its other icons.
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return Response.json(manifest, { headers: { "content-type": "application/manifest+json" } });
}
