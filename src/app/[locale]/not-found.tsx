import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Problem } from "@/components/shell/problem";
import { PublicHeader } from "@/components/shell/public-header";
import { ButtonLink } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("problems"))("notFound") };
}

/** For addresses that lead nowhere, whether somebody is logged in or not. */
export default async function NotFound() {
  const t = await getTranslations("problems");
  return (
    <>
      <PublicHeader />
      <main id="content" tabIndex={-1} className="outline-none">
        <Problem title={t("notFound")} text={t("notFoundText")}>
          <ButtonLink href="/">{t("home")}</ButtonLink>
        </Problem>
      </main>
    </>
  );
}
