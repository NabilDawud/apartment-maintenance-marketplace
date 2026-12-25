import { getLocale, getTranslations } from "next-intl/server";
import { formatDate } from "@/domain/dates";
import { isolate } from "@/i18n/names";
import type { Viewer } from "@/server/access";
import { endTenancy, withdrawJoinRequest } from "@/server/actions/properties";
import { tenantUnits } from "@/server/queries/properties";
import { Page, Section } from "../shell/page";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { ButtonLink } from "../ui/button";
import { ActionDialog } from "../ui/dialog";
import { Plate } from "../ui/marks";
import { Rows } from "../ui/rows";
import { JoinForm } from "./join-form";
import { StillOpen } from "./still-open";

export async function TenantProperties({ viewer }: { viewer: Viewer }) {
  const [t, home, requests, locale, { tenancies, pending }] = await Promise.all([getTranslations("properties"), getTranslations("home"), getTranslations("requests"), getLocale(), tenantUnits(viewer)]);
  return (
    <Page title={t(tenancies.length > 1 ? "tenantTitleMany" : "tenantTitle")}>
      {tenancies.length > 0 && (
        <ul className="mb-12 grid gap-4">
          {tenancies.map(({ id, unit, startedAt, requests: open }) => (
            <li key={id} className="flex flex-wrap items-start justify-between gap-6 rounded-control border border-line bg-white p-5 sm:p-7">
              <div className="flex min-w-0 flex-wrap items-start gap-5">
                <Plate>{unit.label}</Plate>
                <div className="min-w-0 flex-1 basis-28">
                  <h2 className="text-section">{unit.building.name}</h2>
                  <p className="mt-1">
                    <bdi>{unit.building.address}</bdi>
                  </p>
                  <p className="text-muted">
                    {t("tenantOwner", { name: isolate(unit.owner.name) })}
                    <br />
                    {t("tenantSince", { date: formatDate(startedAt, locale) })}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <ButtonLink href={{ pathname: "/requests/new", query: { unit: unit.id } }}>{requests("report")}</ButtonLink>
                <ActionDialog
                  label={t("leave")}
                  look="quietDanger"
                  className="-ms-2"
                  title={t("leaveTitle", { unit: isolate(unit.label) })}
                  text={t("leaveText")}
                  action={endTenancy}
                  fields={{ tenancyId: id }}
                  submit={t("leave")}
                  submitLook="danger"
                >
                  {open.length > 0 && <StillOpen requests={open} text={t("leaveOpen")} />}
                </ActionDialog>
              </div>
            </li>
          ))}
        </ul>
      )}
      {pending.length > 0 && (
        <Section title={home("tenantPending")} className="mb-12">
          <Rows>
            {pending.map((request) => (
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
      <Section title={tenancies.length || pending.length ? t("joinTenant") : home("tenantStart")}>
        {!tenancies.length && !pending.length && <p className="mb-5 text-muted">{t("noUnit")}</p>}
        <JoinForm look={tenancies.length ? "secondary" : "primary"} />
      </Section>
    </Page>
  );
}
