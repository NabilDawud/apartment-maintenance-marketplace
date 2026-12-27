import { getLocale, getTranslations } from "next-intl/server";
import { formatDate } from "@/domain/dates";
import { isolate } from "@/i18n/names";
import { Link } from "@/i18n/navigation";
import type { Viewer } from "@/server/access";
import { returnUnit, withdrawJoinRequest } from "@/server/actions/properties";
import { joinRequests, ownerBuildings } from "@/server/queries/properties";
import { Facade } from "../building/facade";
import { Empty, Page, Section } from "../shell/page";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { ButtonLink } from "../ui/button";
import { ActionDialog } from "../ui/dialog";
import { Plate } from "../ui/marks";
import { Rows } from "../ui/rows";
import { JoinForm } from "./join-form";
import { JoinRequestRows } from "./join-requests";
import { Tenancies } from "./tenancies";
import { UnitCode } from "./unit-code";

export async function OwnerProperties({ viewer }: { viewer: Viewer }) {
  const [t, locale, { buildings, others }, joins] = await Promise.all([getTranslations("properties"), getLocale(), ownerBuildings(viewer), joinRequests(viewer)]);
  const add = <ButtonLink href="/properties/new">{t("add")}</ButtonLink>;
  return (
    <Page title={t("title")} actions={buildings.length + others.length > 0 && add}>
      {joins.incoming.length > 0 && (
        <Section id="asking" title={t("asking")} className="mb-12">
          <Rows strong>
            <JoinRequestRows requests={joins.incoming} />
          </Rows>
        </Section>
      )}

      {buildings.length > 0 && (
        <ul className="grid gap-6 xl:grid-cols-2">
          {buildings.map((building) => (
            <li key={building.id} className="flex flex-col overflow-hidden rounded-control border border-line bg-white">
              <div className="dusk flex flex-1 items-end justify-center border-b-8 border-wall-deep px-4 pt-7">
                <Facade building={building} linkAll />
              </div>
              <div className="p-5 sm:px-6">
                <h2 className="text-item">
                  <Link href={`/properties/${building.id}`} className="-my-2 inline-block py-2 underline decoration-plate/30 underline-offset-4 hover:decoration-plate">
                    {building.name}
                  </Link>
                </h2>
                <p className="text-muted">
                  <bdi>{building.address}</bdi>
                  <br />
                  {t("units", { count: building.units.length })}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {buildings.length + others.length === 0 && <Empty action={add}>{t("none")}</Empty>}

      {others.length > 0 && (
        <Section title={t("others")}>
          <ul className="grid gap-4">
            {others.map((unit) => (
              <li key={unit.id} className="grid gap-5 rounded-control border border-line bg-white p-5 sm:p-6 xl:grid-cols-[minmax(0,1fr)_auto]">
                <div className="flex min-w-0 flex-wrap items-start gap-4">
                  <Plate>{unit.label}</Plate>
                  <div className="min-w-0 flex-1 basis-28">
                    <p className="text-lg font-semibold">
                      <bdi>{unit.building.name}</bdi>
                    </p>
                    <p className="text-muted">
                      <bdi>{unit.building.address}</bdi>
                    </p>
                    <Tenancies unit={unit.label} tenancies={unit.tenancies} />
                    {unit.requests.count > 0 && (
                      <Link href={unit.requests.href} className="inline-flex min-h-11 items-center font-medium underline decoration-plate/40 underline-offset-4 hover:decoration-plate">
                        {t("openRequests", { count: unit.requests.count })}
                      </Link>
                    )}
                    {unit.building.canManageUnitRequests && <p className="mt-1 text-sm text-muted">{t("managedByBuilding")}</p>}
                    <ActionDialog
                      className="-ms-2"
                      label={t("giveUnit")}
                      look="quietDanger"
                      title={t("giveUnitTitle", { unit: isolate(unit.label) })}
                      text={t("giveUnitText")}
                      action={returnUnit}
                      fields={{ unitId: unit.id }}
                      submit={t("giveUnit")}
                      submitLook="danger"
                    />
                  </div>
                </div>
                <UnitCode unitId={unit.id} code={unit.joinCode} unit={unit.label} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {joins.sent.length > 0 && (
        <Section title={t("sent")} className="mt-12!">
          <Rows>
            {joins.sent.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
                <span>{t("sentItem", { unit: isolate(request.unit.label), building: isolate(request.unit.building.name), date: formatDate(request.submittedAt, locale) })}</span>
                <ActionForm action={withdrawJoinRequest} fields={{ joinRequestId: request.id }}>
                  <SubmitButton look="quietDanger">{t("withdraw")}</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </Rows>
        </Section>
      )}

      <Section id="join" title={t("joinOwner")} className="mt-12!">
        <p className="mb-5 text-muted">{t("joinOwnerText")}</p>
        <JoinForm look="secondary" />
      </Section>
    </Page>
  );
}
