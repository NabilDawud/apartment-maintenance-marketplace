import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/domain/dates";
import { isolate } from "@/i18n/names";
import { endTenancy } from "@/server/actions/properties";
import type { RequestLink } from "../requests/request-links";
import { ActionDialog } from "../ui/dialog";
import { StillOpen } from "./still-open";

type Tenancy = { id: string; startedAt: Date; tenant: { name: string }; requests: RequestLink[] };

/** Who rents a unit, with the way to end it. */
export function Tenancies({ unit, tenancies }: { unit: string; tenancies: Tenancy[] }) {
  const t = useTranslations("properties");
  const locale = useLocale();
  if (!tenancies.length) return <p className="text-muted">{t("noTenant")}</p>;
  return (
    <ul>
      {tenancies.map(({ id, tenant, startedAt, requests }) => (
        <li key={id} className="flex flex-wrap items-center gap-x-4">
          <span>{t("tenant", { name: isolate(tenant.name), date: formatDate(startedAt, locale) })}</span>
          <ActionDialog
            label={t("endTenancy")}
            look="quietDanger"
            className="-ms-2"
            title={t("endTenancyTitle", { name: isolate(tenant.name) })}
            text={t("endTenancyText", { unit: isolate(unit) })}
            action={endTenancy}
            fields={{ tenancyId: id }}
            submit={t("endTenancyAction")}
            submitLook="danger"
          >
            {requests.length > 0 && <StillOpen requests={requests} text={t("endTenancyOpen", { name: isolate(tenant.name) })} />}
          </ActionDialog>
        </li>
      ))}
    </ul>
  );
}
