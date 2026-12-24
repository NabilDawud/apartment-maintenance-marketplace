"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Link, usePathname } from "@/i18n/navigation";

/** The same page in the other language. */
export function LanguageLink({ className }: { className?: string }) {
  return (
    <Suspense>
      <LanguageLinkContent className={className} />
    </Suspense>
  );
}

function LanguageLinkContent({ className = "" }: { className?: string }) {
  const t = useTranslations("ui");
  const other = useLocale() === "ar" ? "en" : "ar";
  const query = Object.fromEntries(useSearchParams());
  return (
    <Link href={{ pathname: usePathname(), query }} locale={other} lang={other} hrefLang={other} className={`inline-flex min-h-11 items-center rounded-control px-3 underline-offset-4 hover:underline ${className}`}>
      {t("otherLanguage")}
    </Link>
  );
}
