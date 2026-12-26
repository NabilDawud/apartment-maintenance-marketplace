import type { Metadata, Viewport } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { Beiruti, IBM_Plex_Sans_Arabic } from "next/font/google";
import { notFound } from "next/navigation";
import { ToastProvider } from "@/components/ui/toast";
import { languageOf, routing } from "@/i18n/routing";
import { siteAddress } from "@/server/site";
import "../globals.css";

const beiruti = Beiruti({ subsets: ["arabic", "latin"], variable: "--font-beiruti" });
const plex = IBM_Plex_Sans_Arabic({ subsets: ["arabic", "latin"], weight: ["400", "500", "600"], variable: "--font-plex" });

export const viewport: Viewport = { themeColor: "#1f4564" };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const locale = languageOf((await params).locale);
  const t = await getTranslations({ locale, namespace: "brand" });
  return {
    metadataBase: siteAddress(),
    title: { default: t("title"), template: `%s | ${t("name")}` },
    description: t("description"),
    manifest: `/${locale}/manifest.webmanifest`,
    // What chats show for a link. Next.js adds the title and the text of the page itself.
    openGraph: { type: "website", siteName: t("name"), locale, images: { url: `/share-${locale}.png`, width: 1200, height: 630, alt: t("title") } },
    twitter: { card: "summary_large_image" },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // Only the texts that components in the browser use. Everything else is written into the page on the server.
  const { ui, nav, errors, success, problems, auth, account, device } = await getMessages();

  return (
    <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className={`${beiruti.variable} ${plex.variable}`}>
      <body className="antialiased">
        <NextIntlClientProvider messages={{ ui, nav, errors, success, problems, auth, account, device }}>
          <ToastProvider>{children}</ToastProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
