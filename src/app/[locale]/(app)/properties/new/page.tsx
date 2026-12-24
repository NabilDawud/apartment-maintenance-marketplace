import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BuildingFields } from "@/components/properties/building-form";
import { Page } from "@/components/shell/page";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { createBuilding } from "@/server/actions/properties";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("properties"))("newTitle") };
}

export default async function NewBuildingPage() {
  await requireViewer("OWNER");
  const t = await getTranslations("properties");
  return (
    <Page title={t("newTitle")} back={{ href: "/properties", label: t("title") }} narrow>
      <ActionForm action={createBuilding} className="grid gap-6">
        <BuildingFields />
        <SubmitButton className="justify-self-start">{t("create")}</SubmitButton>
      </ActionForm>
    </Page>
  );
}
