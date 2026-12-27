import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ReportedBefore } from "@/components/requests/reported-before";
import { Empty, Page } from "@/components/shell/page";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ButtonLink } from "@/components/ui/button";
import { CategoryIcon } from "@/components/ui/category-icon";
import { PhotoField } from "@/components/ui/photo-field";
import { CheckField, ChoiceField, SelectField, TextArea, TextField } from "@/components/ui/fields";
import { limits } from "@/domain/limits";
import { MAX_PHOTOS } from "@/domain/photos";
import { placeValue } from "@/domain/places";
import { isolate, nameIn } from "@/i18n/names";
import { createRequest } from "@/server/actions/requests";
import { placesToReport, tenantUnits } from "@/server/queries/properties";
import { reportedBefore } from "@/server/queries/requests";
import { activeCategories } from "@/server/queries/workers";
import type { Viewer } from "@/server/access";
import { photoStoreState } from "@/server/services/photos";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("report"))("title") };
}

/** `value` is what the form sends, `name` says the whole place, and `label` is short because it stands under the name of its building. */
type Choice = { value: string; name: string; label: string; isAsked: boolean };

/** Where this person can report a problem, by building. `?unit=` and `?building=` choose one of them. */
async function placesFor(viewer: Viewer, query: { unit?: unknown; building?: unknown }): Promise<{ building: string; choices: Choice[] }[]> {
  const [t, report] = await Promise.all([getTranslations("requests"), getTranslations("report")]);
  const inUnit = (value: string, building: string, unit: { id: string; label: string }): Choice => ({
    value,
    name: t("place", { building: isolate(building), unit: isolate(unit.label) }),
    label: t("unit", { unit: isolate(unit.label) }),
    isAsked: unit.id === query.unit,
  });
  if (viewer.role === "TENANT") {
    const { tenancies } = await tenantUnits(viewer);
    return tenancies.map(({ id, unit }) => ({ building: unit.building.name, choices: [inUnit(id, unit.building.name, unit)] }));
  }
  return (await placesToReport(viewer)).map(({ building: { id, name }, shared, units }) => ({
    building: name,
    choices: [
      ...(shared ? [{ value: placeValue({ buildingId: id }), name: t("placeShared", { building: isolate(name) }), label: report("shared"), isAsked: id === query.building }] : []),
      ...units.map((unit) => inUnit(placeValue({ unitId: unit.id }), name, unit)),
    ],
  }));
}

export default async function ReportPage({ searchParams }: PageProps<"/[locale]/requests/new">) {
  const viewer = await requireViewer("TENANT", "OWNER");
  const isOwner = viewer.role === "OWNER";
  const [t, requests, home, locale, buildings, categories, before, store] = await Promise.all([
    getTranslations("report"),
    getTranslations("requests"),
    getTranslations("home"),
    getLocale(),
    placesFor(viewer, await searchParams),
    activeCategories(),
    reportedBefore(viewer),
    photoStoreState(),
  ]);
  const back = { href: "/requests", label: requests("title") };
  const choices = buildings.flatMap((building) => building.choices);

  if (!choices.length) {
    return (
      <Page title={t(isOwner ? "noPlace" : "noUnit")} back={back} narrow>
        <Empty action={isOwner ? <ButtonLink href="/properties/new">{home("ownerStartAction")}</ButtonLink> : <ButtonLink href="/properties">{home("tenantStart")}</ButtonLink>}>
          {t(isOwner ? "noPlaceText" : "noUnitText")}
        </Empty>
      </Page>
    );
  }
  const only = choices.length === 1 ? choices[0] : null;
  const asked = choices.find((choice) => choice.isAsked)?.value;
  return (
    <Page title={t("title")} back={back} intro={only?.name} narrow>
      <ActionForm action={createRequest} fields={only ? { place: only.value } : undefined} className="grid gap-7">
        {!only && !isOwner && <ChoiceField name="place" legend={t("where")} defaultValue={asked} choices={choices.map(({ value, name }) => ({ value, label: name }))} />}
        {!only && isOwner && (
          <SelectField
            name="place"
            label={t("where")}
            hint={t("whereHint")}
            defaultValue={asked}
            placeholder
            options={buildings.map(({ building, choices: options }) => ({ group: building, options }))}
          />
        )}
        <div>
          <ChoiceField
            name="categoryId"
            legend={t("category")}
            columns="@2xs:grid-cols-2 @min-[40rem]:grid-cols-3"
            choices={categories.map((category) => ({ value: category.id, label: nameIn(locale, category), icon: <CategoryIcon code={category.code} className="size-6 @max-sm:hidden" /> }))}
          />
          <ReportedBefore notes={categories.flatMap((category) => before.filter(({ categoryId }) => categoryId === category.id).map((found) => ({ ...found, text: t(isOwner ? "alreadyOpen" : "reportedBefore", { trade: nameIn(locale, category) }) })))} />
        </div>
        <TextField name="title" label={t("name")} hint={t("nameHint")} maxLength={limits.requestTitle} />
        <TextArea name="description" label={t("description")} hint={t("descriptionHint")} rows={5} maxLength={limits.description} />
        {store === "open" && <PhotoField name="photos" label={t("photos")} hint={t(isOwner ? "photosHintOwner" : "photosHint", { max: MAX_PHOTOS })} max={MAX_PHOTOS} />}
        {store === "full" && <p className="text-muted">{t("photosFull")}</p>}
        <CheckField name="urgent" label={t("urgent")} hint={t("urgentHint")} />
        <SubmitButton className="justify-self-start">{t("send")}</SubmitButton>
      </ActionForm>
    </Page>
  );
}
