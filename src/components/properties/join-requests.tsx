import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/domain/dates";
import { isolate } from "@/i18n/names";
import { decideJoinRequest } from "@/server/actions/properties";
import type { IncomingJoinRequest } from "@/server/queries/properties";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { ActionDialog } from "../ui/dialog";
import { Light, Plate } from "../ui/marks";

/** People who ask to join a unit, or to take one over, with the answer beside them. */
export function JoinRequestRows({ requests }: { requests: IncomingJoinRequest[] }) {
  const t = useTranslations("properties");
  const locale = useLocale();
  return requests.map(({ id, kind, person, unit, submittedAt }) => {
    const values = { name: isolate(person.name), unit: isolate(unit.label), building: isolate(unit.building.name) };
    return (
      <li key={id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-5">
        <span className="self-start pt-0.5">
          <Plate>{unit.label}</Plate>
        </span>
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-snug">{t(kind === "tenant" ? "asksTenant" : "asksOwner", values)}</p>
          <p className="mt-1 flex items-start gap-2.5 text-muted">
            <Light state="lit" className="mt-1.5" />
            <span className="wrap-anywhere">
              <bdi>{person.email}</bdi>
              <br />
              {formatDate(submittedAt, locale)}
            </span>
          </p>
        </div>
        <div className="col-start-2 flex flex-wrap items-start gap-3 sm:col-start-3">
          {kind === "tenant" ? (
            <ActionForm action={decideJoinRequest} fields={{ joinRequestId: id, kind, decision: "APPROVED" }}>
              <SubmitButton>{t("approve")}</SubmitButton>
            </ActionForm>
          ) : (
            <ActionDialog
              label={t("approve")}
              look="primary"
              title={t("approveOwnerTitle", values)}
              text={t("approveOwnerText", values)}
              action={decideJoinRequest}
              fields={{ joinRequestId: id, kind, decision: "APPROVED" }}
              submit={t("approveOwnerAction")}
            />
          )}
          <ActionForm action={decideJoinRequest} fields={{ joinRequestId: id, kind, decision: "REJECTED" }}>
            <SubmitButton look="secondary">{t("reject")}</SubmitButton>
          </ActionForm>
        </div>
      </li>
    );
  });
}
