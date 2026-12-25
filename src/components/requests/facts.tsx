import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { isolate, nameIn } from "@/i18n/names";
import type { Viewer } from "@/server/access";
import type { RequestDetails } from "@/server/queries/requests";
import { Fact, Facts } from "../ui/facts";

/** The fixed details of a request: where, who, and what was agreed. */
export function RequestFacts({ request, viewer }: { request: RequestDetails; viewer: Viewer }) {
  const t = useTranslations("request");
  const place = useTranslations("requests");
  const ui = useTranslations("ui");
  const locale = useLocale();
  const { work, building } = request;
  return (
    <section>
      <h2 className="text-section">{t("facts")}</h2>
      <Facts className="mt-3 sm:grid-cols-2 lg:grid-cols-1">
        <Fact label={t("place")}>{place("place", { building: isolate(building.name), unit: isolate(request.unit.label) })}</Fact>
        <Fact label={t("address")}>
          <bdi>{building.address}</bdi>
          <br />
          <bdi>{building.area}</bdi>
        </Fact>
        <Fact label={t("category")}>{nameIn(locale, request.category)}</Fact>
        {viewer.role !== "OWNER" && <Fact label={t("owner")}><bdi>{request.ownerName}</bdi></Fact>}
        {viewer.role !== "TENANT" && (
          <Fact label={t("tenant")}>
            <bdi>{request.tenantName}</bdi>
            {request.movedOutAt && <span className="block text-muted">{t("movedOutOn", { date: formatDate(request.movedOutAt, locale) })}</span>}
          </Fact>
        )}
        {work && viewer.role !== "WORKER" && <Fact label={t("worker")}><bdi>{work.workerName}</bdi></Fact>}
        {work?.amountAgorot && (
          <Fact label={t("price")}>
            <span className="font-display text-item font-bold">{formatMoney(work.amountAgorot, locale)}</span>
          </Fact>
        )}
        {work?.date && <Fact label={t("date")}>{work.isDayPassed ? ui("passed", { date: formatDate(work.date, locale) }) : formatDate(work.date, locale)}</Fact>}
        {work?.duration && <Fact label={t("duration")}><bdi>{work.duration}</bdi></Fact>}
        {work?.amountAgorot && work.scope && <Fact label={t("scope")}><bdi>{work.scope}</bdi></Fact>}
        {work?.notes && <Fact label={t("workerNotes")}><bdi>{work.notes}</bdi></Fact>}
      </Facts>
    </section>
  );
}
