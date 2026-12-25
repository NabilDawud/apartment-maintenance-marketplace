import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ReportedBefore } from "@/components/requests/reported-before";
import { Empty, Page } from "@/components/shell/page";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ButtonLink } from "@/components/ui/button";
import { CategoryIcon } from "@/components/ui/category-icon";
import { CheckField, ChoiceField, TextArea, TextField } from "@/components/ui/fields";
import { limits } from "@/domain/limits";
import { isolate, nameIn } from "@/i18n/names";
import { createRequest } from "@/server/actions/requests";
import { tenantUnits } from "@/server/queries/properties";
import { reportedBefore } from "@/server/queries/requests";
import { activeCategories } from "@/server/queries/workers";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("report"))("title") };
}

export default async function ReportPage({ searchParams }: PageProps<"/[locale]/requests/new">) {
  const viewer = await requireViewer("TENANT");
  const [query, t, requests, home, locale, { tenancies }, categories, before] = await Promise.all([
    searchParams,
    getTranslations("report"),
    getTranslations("requests"),
    getTranslations("home"),
    getLocale(),
    tenantUnits(viewer),
    activeCategories(),
    reportedBefore(viewer),
  ]);
  const back = { href: "/requests", label: requests("title") };
  const place = (unit: (typeof tenancies)[number]["unit"]) => requests("place", { building: isolate(unit.building.name), unit: isolate(unit.label) });

  if (!tenancies.length) {
    return (
      <Page title={t("noUnit")} back={back} narrow>
        <Empty action={<ButtonLink href="/properties">{home("tenantStart")}</ButtonLink>}>{t("noUnitText")}</Empty>
      </Page>
    );
  }
  const [only] = tenancies;
  return (
    <Page title={t("title")} back={back} intro={tenancies.length === 1 && place(only.unit)} narrow>
      <ActionForm action={createRequest} fields={tenancies.length === 1 ? { tenancyId: only.id } : undefined} className="grid gap-7">
        {tenancies.length > 1 && (
          <ChoiceField
            name="tenancyId"
            legend={t("where")}
            defaultValue={tenancies.find((tenancy) => tenancy.unit.id === query.unit)?.id}
            choices={tenancies.map((tenancy) => ({ value: tenancy.id, label: place(tenancy.unit) }))}
          />
        )}
        <div>
          <ChoiceField
            name="categoryId"
            legend={t("category")}
            columns="@2xs:grid-cols-2 @min-[40rem]:grid-cols-3"
            choices={categories.map((category) => ({ value: category.id, label: nameIn(locale, category), icon: <CategoryIcon code={category.code} className="size-6 @max-sm:hidden" /> }))}
          />
          <ReportedBefore notes={categories.flatMap((category) => before.filter(({ categoryId }) => categoryId === category.id).map((found) => ({ ...found, text: t("reportedBefore", { trade: nameIn(locale, category) }) })))} />
        </div>
        <TextField name="title" label={t("name")} hint={t("nameHint")} maxLength={limits.requestTitle} />
        <TextArea name="description" label={t("description")} hint={t("descriptionHint")} rows={5} maxLength={limits.description} />
        <CheckField name="urgent" label={t("urgent")} hint={t("urgentHint")} />
        <SubmitButton className="justify-self-start">{t("send")}</SubmitButton>
      </ActionForm>
    </Page>
  );
}
