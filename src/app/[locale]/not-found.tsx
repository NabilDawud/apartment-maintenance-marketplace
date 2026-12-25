import { getTranslations } from "next-intl/server";
import { Problem } from "@/components/shell/problem";
import { ButtonLink } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("problems");
  return (
    <main id="content">
      <Problem title={t("notFound")} text={t("notFoundText")}>
        <ButtonLink href="/">{t("home")}</ButtonLink>
      </Problem>
    </main>
  );
}
