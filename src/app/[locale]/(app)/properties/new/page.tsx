import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { BuildingFields } from "@/components/properties/building-form";
import { Page } from "@/components/shell/page";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { nameIn } from "@/i18n/names";
import { createBuilding } from "@/server/actions/properties";
import { activeAreas } from "@/server/queries/workers";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("properties"))("newTitle") };
}

export default async function NewBuildingPage() {
  await requireViewer("OWNER");
  const [t, locale, areas] = await Promise.all([getTranslations("properties"), getLocale(), activeAreas()]);
  return (
    <Page title={t("newTitle")} back={{ href: "/properties", label: t("title") }} narrow>
      <ActionForm action={createBuilding} className="grid gap-6">
        <BuildingFields regions={areas.map((area) => ({ value: area.id, label: nameIn(locale, area) }))} />
        <SubmitButton className="justify-self-start">{t("create")}</SubmitButton>
      </ActionForm>
    </Page>
  );
}
