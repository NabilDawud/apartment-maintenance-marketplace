import { cache } from "react";
import { Archive, Pencil, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Facade } from "@/components/building/facade";
import { BuildingFields, UnitTypeAndFloor } from "@/components/properties/building-form";
import { Tenancies } from "@/components/properties/tenancies";
import { UnitCode } from "@/components/properties/unit-code";
import { Empty, Page, Section } from "@/components/shell/page";
import { ButtonLink } from "@/components/ui/button";
import { ActionDialog } from "@/components/ui/dialog";
import { TextArea, TextField } from "@/components/ui/fields";
import { Light, Plate } from "@/components/ui/marks";
import { floorToShow } from "@/domain/floors";
import { limits } from "@/domain/limits";
import { isolate, nameIn } from "@/i18n/names";
import { Link } from "@/i18n/navigation";
import { addUnits, archiveBuilding, archiveUnit, returnUnit, updateBuilding, updateUnit } from "@/server/actions/properties";
import { buildingDetails, type BuildingDetails, type Light as LightState } from "@/server/queries/properties";
import { activeAreas } from "@/server/queries/workers";
import { requireViewer } from "@/server/session";

const load = cache(async (id: string) => {
  const building = await buildingDetails(await requireViewer("OWNER"), id);
  if (!building) notFound();
  return building;
});

export async function generateMetadata({ params }: PageProps<"/[locale]/properties/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id)).name };
}

export default async function BuildingPage({ params }: PageProps<"/[locale]/properties/[id]">) {
  const building = await load((await params).id);
  const [t, ui, requests, locale, areas] = await Promise.all([getTranslations("properties"), getTranslations("ui"), getTranslations("requests"), getLocale(), activeAreas()]);
  const add = (look: "primary" | "secondary") => (
    <ActionDialog label={t("addUnits")} look={look} title={t("addUnits")} action={addUnits} fields={{ buildingId: building.id }} submit={t("addUnits")}>
      <TextArea name="labels" label={t("labels")} hint={t("labelsHint")} rows={2} maxLength={2000} />
      <UnitTypeAndFloor />
    </ActionDialog>
  );
  return (
    <Page
      title={<span dir="auto">{building.name}</span>}
      back={{ href: "/properties", label: t("title") }}
      intro={
        <>
          <bdi>{building.address}</bdi>
          <br />
          <bdi>{building.area}</bdi>
          {building.region ? ` (${nameIn(locale, building.region)})` : <span className="mt-2 block">{t("noRegion")}</span>}
        </>
      }
      actions={
        <>
          {building.units.length > 0 && add("primary")}
          <ActionDialog label={t("edit")} title={t("editTitle")} action={updateBuilding} fields={{ buildingId: building.id }} submit={ui("save")}>
            <BuildingFields building={building} regions={areas.map((area) => ({ value: area.id, label: nameIn(locale, area) }))} />
          </ActionDialog>
        </>
      }
    >
      {building.units.length === 0 ? (
        <Empty action={add("primary")}>{t("units", { count: 0 })}</Empty>
      ) : (
        <>
          <div className="dusk flex justify-center overflow-hidden rounded-t-control border-b-8 border-wall-deep px-4 pt-8">
            <Facade building={building} linkAll className="min-w-0" />
          </div>
          <Section title={t("unitsTitle")} className="mt-10!">
            <p className="mb-5 text-muted">{t("unitsText")}</p>
            <ul className="divide-y divide-line border-y border-line">
              {building.units.map((unit) => (
                <Unit key={unit.id} unit={unit} />
              ))}
            </ul>
          </Section>
        </>
      )}
      <Section
        id="shared"
        title={requests("shared")}
        className="mt-12! scroll-mt-24"
        actions={
          <ButtonLink href={{ pathname: "/requests/new", query: { building: building.id } }} look="secondary">
            {requests("report")}
          </ButtonLink>
        }
      >
        <p className="text-muted">{t("sharedText")}</p>
        {building.shared.count > 0 && <RequestsLink {...building.shared}>{t("openRequests", { count: building.shared.count })}</RequestsLink>}
      </Section>
      <div className="mt-10">
        <ActionDialog
          className="-ms-2"
          label={t("archive")}
          look="quietDanger"
          title={t("archiveTitle", { building: isolate(building.name) })}
          text={t("archiveText")}
          action={archiveBuilding}
          fields={{ buildingId: building.id }}
          submit={t("archive")}
          submitLook="danger"
        />
      </div>
    </Page>
  );
}

function RequestsLink({ href, light, children }: { href: string; light: LightState; children: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-2.5 font-medium underline decoration-plate/40 underline-offset-4 hover:decoration-plate">
      <Light state={light} />
      {children}
    </Link>
  );
}

async function Unit({ unit }: { unit: BuildingDetails["units"][number] }) {
  const [t, ui] = await Promise.all([getTranslations("properties"), getTranslations("ui")]);
  const name = { unit: isolate(unit.label) };
  const floorNumber = unit.floor && floorToShow(unit.floor);
  return (
    <li id={`unit-${unit.id}`} className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-5 gap-y-3 py-5 target:bg-white sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-y-4 xl:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
      <span>
        <Plate>{unit.label}</Plate>
      </span>
      <div className="min-w-0 max-sm:order-1 max-sm:col-span-full">
        <p className="font-medium">
          {t(unit.type)}
          {unit.floor && <span className="font-normal text-muted"> ({typeof floorNumber !== "number" ? <bdi>{unit.floor}</bdi> : t("floorValue", { floor: isolate(String(floorNumber)) })})</span>}
        </p>
        {unit.otherOwner ? <p className="text-muted">{t("otherOwner", { name: isolate(unit.otherOwner) })}</p> : <Tenancies unit={unit.label} tenancies={unit.tenancies} />}
        {(unit.isAsked || unit.requests.count > 0) && (
          <div className="flex flex-wrap gap-x-6">
            {unit.isAsked && <RequestsLink href="/properties#asking" light="lit">{t("asking")}</RequestsLink>}
            {unit.requests.count > 0 && <RequestsLink {...unit.requests}>{t("openRequests", { count: unit.requests.count })}</RequestsLink>}
          </div>
        )}
      </div>
      <div className="flex xl:col-start-4 xl:row-start-1">
        <ActionDialog
          label={
            <>
              <Pencil aria-hidden className="size-5" />
              <span className="sr-only">{t("editUnit", name)}</span>
            </>
          }
          look="quiet"
          className="min-w-11"
          title={t("editUnit", name)}
          action={updateUnit}
          fields={{ unitId: unit.id }}
          submit={ui("save")}
        >
          <TextField name="label" label={t("label")} maxLength={limits.unitLabel} defaultValue={unit.label} />
          <UnitTypeAndFloor type={unit.type} floor={unit.floor} />
        </ActionDialog>
        {/* Only a unit of your own can be archived. */}
        {unit.otherOwner ? (
            <ActionDialog
              label={
                <>
                  <Undo2 aria-hidden className="size-5" />
                  <span className="sr-only">{t("takeUnit", name)}</span>
                </>
              }
              look="quietDanger"
              className="min-w-11"
              title={t("takeUnitTitle", name)}
              text={t("takeUnitText", { name: isolate(unit.otherOwner) })}
              action={returnUnit}
              fields={{ unitId: unit.id }}
              submit={t("takeUnit", name)}
              submitLook="danger"
            />
        ) : (
            <ActionDialog
              label={
                <>
                  <Archive aria-hidden className="size-5" />
                  <span className="sr-only">{t("archiveUnit", name)}</span>
                </>
              }
              look="quietDanger"
              className="min-w-11"
              title={t("archiveUnitTitle", name)}
              text={t("archiveUnitText")}
              action={archiveUnit}
              fields={{ unitId: unit.id }}
              submit={t("archiveUnit", name)}
              submitLook="danger"
            />
        )}
      </div>
      {!unit.otherOwner && (
        <div className="max-sm:order-1 max-sm:col-span-full sm:col-start-2 sm:col-end-4 xl:col-start-3 xl:col-end-4 xl:row-start-1">
          <UnitCode unitId={unit.id} code={unit.joinCode} unit={unit.label} />
        </div>
      )}
    </li>
  );
}
