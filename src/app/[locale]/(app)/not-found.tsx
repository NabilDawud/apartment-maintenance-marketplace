import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Problem } from "@/components/shell/problem";
import { ButtonLink } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("problems"))("notFound") };
}

export default async function NotFound() {
  const t = await getTranslations("problems");
  return (
    <Problem title={t("notFound")} text={t("notFoundText")}>
      <ButtonLink href="/dashboard">{t("home")}</ButtonLink>
    </Problem>
  );
}
