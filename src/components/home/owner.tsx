import { getLocale, getTranslations } from "next-intl/server";
import { formatDate } from "@/domain/dates";
import { pageOf } from "@/domain/lists";
import { isolate } from "@/i18n/names";
import type { Viewer } from "@/server/access";
import { hasTenants, joinRequests, ownerBuildings } from "@/server/queries/properties";
import { openRequests } from "@/server/queries/requests";
import { PlainFacade } from "../building/facade";
import { JoinRequestRows } from "../properties/join-requests";
import { RequestRows } from "../requests/rows";
import { Section } from "../shell/page";
import { ButtonLink } from "../ui/button";
import { Rows } from "../ui/rows";
import { HomeBand, HomeContent, RestLink } from "./band";
import { Street } from "./street";

export async function OwnerHome({ viewer }: { viewer: Viewer }) {
  const rows = await openRequests(viewer);
  const [t, properties, requests, locale, { buildings, elsewhere }, joins, rented] = await Promise.all([
    getTranslations("home"),
    getTranslations("properties"),
    getTranslations("requests"),
    getLocale(),
    ownerBuildings(viewer, rows),
    joinRequests(viewer),
    hasTenants(viewer),
  ]);
  const mine = rows.filter((row) => row.mine);
  const rest = rows.filter((row) => !row.mine);
  const waiting = mine.length + joins.incoming.length;

  const sent = joins.sent.length > 0 && (
    <Section title={properties("sent")}>
      <Rows>
        {joins.sent.map((request) => (
          <li key={request.id} className="py-4">
            {properties("sentItem", { unit: isolate(request.unit.label), building: isolate(request.unit.building.name), date: formatDate(request.submittedAt, locale) })}
          </li>
        ))}
      </Rows>
    </Section>
  );

  if (!buildings.length && !elsewhere.length) {
    return (
      <>
        <HomeBand title={t("ownerStart")} text={t("ownerStartText")} scene={<PlainFacade />}>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/properties/new" look="onDusk">
              {t("ownerStartAction")}
            </ButtonLink>
            <ButtonLink href="/properties#join" look="outlineOnDusk">
              {t("ownerJoin")}
            </ButtonLink>
          </div>
        </HomeBand>
        {sent && <HomeContent>{sent}</HomeContent>}
      </>
    );
  }

  const scene = <Street own={buildings} elsewhere={elsewhere} />;
  const needsTenants = !waiting && !rows.length && !rented;

  return (
    <>
      {needsTenants ? (
        <HomeBand title={t("ownerShare")} text={t("ownerShareText")} scene={scene}>
          <ButtonLink href={buildings.length === 1 ? `/properties/${buildings[0].id}` : "/properties"} look="onDusk">
            {t("ownerShareAction")}
          </ButtonLink>
        </HomeBand>
      ) : (
        <HomeBand title={waiting ? t("waiting", { count: waiting }) : t("nothing")} text={waiting ? t("legend") : t("nothingText")} scene={scene}>
          <ButtonLink href="/requests/new" look="onDusk">
            {requests("report")}
          </ButtonLink>
        </HomeBand>
      )}
      {(waiting > 0 || rest.length > 0 || sent) && (
        <HomeContent>
          {waiting > 0 && (
            <Section title={t("list")}>
              <Rows strong>
                <JoinRequestRows requests={joins.incoming} />
                <RequestRows rows={pageOf(mine).rows} />
              </Rows>
              <RestLink of={mine} href="/requests">
                {t("all")}
              </RestLink>
            </Section>
          )}
          {rest.length > 0 && (
            <Section title={t("others")}>
              <Rows>
                <RequestRows rows={rest.slice(0, 10)} />
              </Rows>
              <ButtonLink href="/requests" look="quiet" className="mt-3 -ms-2">
                {t("all")}
              </ButtonLink>
            </Section>
          )}
          {sent}
        </HomeContent>
      )}
    </>
  );
}
