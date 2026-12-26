import type { Metadata, Viewport } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { Beiruti, IBM_Plex_Sans_Arabic } from "next/font/google";
import { notFound } from "next/navigation";
import { ToastProvider } from "@/components/ui/toast";
import { routing } from "@/i18n/routing";
import "../globals.css";

const beiruti = Beiruti({ subsets: ["arabic", "latin"], variable: "--font-beiruti" });
const plex = IBM_Plex_Sans_Arabic({ subsets: ["arabic", "latin"], weight: ["400", "500", "600"], variable: "--font-plex" });

export const viewport: Viewport = { themeColor: "#1f4564" };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const language = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  const t = await getTranslations({ locale: language, namespace: "brand" });
  return { title: { default: t("title"), template: `%s | ${t("name")}` }, description: t("description"), manifest: `/${language}/manifest.webmanifest` };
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
