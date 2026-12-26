import { getLocale, getTranslations } from "next-intl/server";
import { formatDate } from "@/domain/dates";
import { namesIn } from "@/i18n/names";
import type { Viewer } from "@/server/access";
import { openPage } from "@/server/queries/requests";
import { pendingProfiles } from "@/server/queries/workers";
import { PlainFacade } from "../building/facade";
import { RequestRows } from "../requests/rows";
import { Section } from "../shell/page";
import { TradeMark } from "../tenders/rows";
import { ButtonLink } from "../ui/button";
import { Row, Rows } from "../ui/rows";
import { HomeBand, HomeContent } from "./band";

export async function AdminHome({ viewer }: { viewer: Viewer }) {
  const [t, locale, profiles, { rows: requests }] = await Promise.all([getTranslations("home"), getLocale(), pendingProfiles(viewer), openPage(viewer)]);
  return (
    <>
      <HomeBand
        title={profiles.length ? t("waiting", { count: profiles.length }) : t("nothing")}
        text={profiles.length ? undefined : t("nothingText")}
        scene={<PlainFacade lit={profiles.length} busy={requests.length} />}
      />
      {(profiles.length > 0 || requests.length > 0) && (
        <HomeContent>
          {profiles.length > 0 && (
            <Section title={t("list")}>
              <Rows strong>
                {profiles.map((profile) => (
                  <Row
                    key={profile.id}
                    href={`/reviews#${profile.id}`}
                    mark={<TradeMark code={profile.categories[0]?.code ?? ""} />}
                    title={profile.name}
                    place={namesIn(locale, profile.categories)}
                    light="lit"
                    step={profile.submittedAt && t("adminApplication", { date: formatDate(profile.submittedAt, locale) })}
                    action={t("adminApplicationAction")}
                  />
                ))}
              </Rows>
            </Section>
          )}
          {requests.length > 0 && (
            <Section title={t("others")}>
              <Rows>
                <RequestRows rows={requests.slice(0, 10)} />
              </Rows>
              <ButtonLink href="/requests" look="quiet" className="mt-3 -ms-2">
                {t("all")}
              </ButtonLink>
            </Section>
          )}
        </HomeContent>
      )}
    </>
  );
}
