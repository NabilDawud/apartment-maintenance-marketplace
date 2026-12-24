import { getLocale, getTranslations } from "next-intl/server";
import { formatDate } from "@/domain/dates";
import { isolate } from "@/i18n/names";
import type { Viewer } from "@/server/access";
import { tenantUnits } from "@/server/queries/properties";
import { openRequests } from "@/server/queries/requests";
import { PlainFacade } from "../building/facade";
import { JoinForm } from "../properties/join-form";
import { RequestRows } from "../requests/rows";
import { Section } from "../shell/page";
import { ButtonLink } from "../ui/button";
import { Rows } from "../ui/rows";
import { HomeBand, HomeContent } from "./band";

export async function TenantHome({ viewer }: { viewer: Viewer }) {
  const [t, requests, locale, { tenancies, pending }, rows] = await Promise.all([getTranslations("home"), getTranslations("requests"), getLocale(), tenantUnits(viewer), openRequests(viewer)]);
  const mine = rows.filter((row) => row.mine);
  const rest = rows.filter((row) => !row.mine);

  if (!tenancies.length && !rows.length) {
    const [asked] = pending;
    if (asked) {
      return (
        <HomeBand
          title={t("tenantPending")}
          text={t("tenantPendingText", { unit: isolate(asked.unit.label), building: isolate(asked.unit.building.name), date: formatDate(asked.submittedAt, locale) })}
          scene={<PlainFacade busy={1} unit={asked.unit.label} />}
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
      <HomeBand
        title={mine.length ? t("waiting", { count: mine.length }) : t("nothing")}
        text={mine.length ? undefined : t("nothingText")}
        scene={<PlainFacade lit={mine.length ? 1 : 0} busy={!mine.length && rest.length ? 1 : 0} unit={tenancies[0]?.unit.label} />}
      >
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
                <RequestRows rows={mine} />
              </Rows>
            </Section>
          )}
          {rest.length > 0 && (
            <Section title={t("others")}>
              <Rows>
                <RequestRows rows={rest} />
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
