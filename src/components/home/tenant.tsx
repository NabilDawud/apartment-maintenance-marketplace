import { getLocale, getTranslations } from "next-intl/server";
import { formatDate } from "@/domain/dates";
import { pageOf } from "@/domain/lists";
import { isolate } from "@/i18n/names";
import type { Viewer } from "@/server/access";
import { tenantBuildings, tenantUnits } from "@/server/queries/properties";
import { openRequests } from "@/server/queries/requests";
import { PlainFacade } from "../building/facade";
import { JoinForm } from "../properties/join-form";
import { RequestRows } from "../requests/rows";
import { Section } from "../shell/page";
import { ButtonLink } from "../ui/button";
import { Rows } from "../ui/rows";
import { HomeBand, HomeContent } from "./band";
import { Street } from "./street";

export async function TenantHome({ viewer }: { viewer: Viewer }) {
  const [t, requests, locale, units, rows] = await Promise.all([getTranslations("home"), getTranslations("requests"), getLocale(), tenantUnits(viewer), openRequests(viewer)]);
  const { tenancies, pending } = units;
  const scene = <Street elsewhere={tenantBuildings(units, rows)} />;
  const mine = rows.filter((row) => row.mine);
  const rest = rows.filter((row) => !row.mine);

  if (!tenancies.length && !rows.length) {
    const [asked] = pending;
    if (asked) {
      return (
        <HomeBand
          title={t("tenantPending")}
          text={t("tenantPendingText", { unit: isolate(asked.unit.label), building: isolate(asked.unit.building.name), date: formatDate(asked.submittedAt, locale) })}
          scene={scene}
        />
      );
    }
    return (
      <HomeBand title={t("tenantStart")} text={t("tenantStartText")} scene={<PlainFacade />}>
        <div className="mb-2 max-w-md rounded-control bg-white p-5 text-ink [--focus:var(--color-plate)] sm:p-6">
          <JoinForm />
        </div>
      </HomeBand>
    );
  }

  return (
    <>
      <HomeBand title={mine.length ? t("waiting", { count: mine.length }) : t("nothing")} text={mine.length ? t("legend") : t("nothingText")} scene={scene}>
        {tenancies.length > 0 && (
          <ButtonLink href="/requests/new" look="onDusk">
            {requests("report")}
          </ButtonLink>
        )}
      </HomeBand>
      {rows.length > 0 && (
        <HomeContent>
          {mine.length > 0 && (
            <Section title={t("list")}>
              <Rows strong>
                <RequestRows rows={pageOf(mine).rows} />
              </Rows>
            </Section>
          )}
          {rest.length > 0 && (
            <Section title={t("others")}>
              <Rows>
                <RequestRows rows={pageOf(rest).rows} />
              </Rows>
            </Section>
          )}
          <ButtonLink href="/requests" look="quiet" className="mt-3 -ms-2">
            {t("all")}
          </ButtonLink>
        </HomeContent>
      )}
    </>
  );
}
