import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { LanguageLink } from "./language-link";
import { Logo } from "./logo";

export function PublicHeader({ onDusk, children }: { onDusk?: boolean; children?: ReactNode }) {
  const t = useTranslations("ui");
  return (
    <header className="relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 sm:px-8">
      <a href="#content" className="absolute start-5 top-2 z-20 -translate-y-20 rounded-control bg-white px-4 py-2 font-medium text-ink opacity-0 focus:translate-y-0 focus:opacity-100">
        {t("skip")}
      </a>
      <Logo href="/" onDusk={onDusk} />
      <div className="flex flex-wrap items-center gap-1 sm:gap-3">
        <LanguageLink />
        {children}
      </div>
    </header>
  );
}
