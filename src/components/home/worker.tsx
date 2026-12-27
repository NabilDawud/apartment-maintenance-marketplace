import { getTranslations } from "next-intl/server";
import { pageOf } from "@/domain/lists";
import { isolate } from "@/i18n/names";
import type { Viewer } from "@/server/access";
import { openRequests } from "@/server/queries/requests";
import { tendersFor } from "@/server/queries/tenders";
import { ownProfile } from "@/server/queries/workers";
import { PlainFacade } from "../building/facade";
import { RequestRows } from "../requests/rows";
import { Section } from "../shell/page";
import { TenderRows, TradeMark } from "../tenders/rows";
import { ButtonLink } from "../ui/button";
import { Row, Rows } from "../ui/rows";
import { HomeBand, HomeContent, RestLink } from "./band";

export async function WorkerHome({ viewer }: { viewer: Viewer }) {
  const [t, nav, profiles, { profile }, jobs, tenders] = await Promise.all([getTranslations("home"), getTranslations("nav"), getTranslations("profile"), ownProfile(viewer), openRequests(viewer), tendersFor(viewer)]);
  const status = profile?.status ?? "DRAFT";
  const mine = jobs.filter((job) => job.mine);
  const rest = jobs.filter((job) => !job.mine);
  const returned = status === "CHANGES_REQUESTED" || status === "REJECTED";
  const waiting = mine.length + tenders.fresh.length + (returned ? 1 : 0);
  const inProgress = rest.length + tenders.sent.length;

  const stopped = status === "SUSPENDED" && (
    <p className="whitespace-pre-line wrap-anywhere">{profile?.decisionReason ? profiles("reason", { reason: isolate(profile.decisionReason) }) : profiles("SUSPENDEDText")}</p>
  );

  let band;
  if (status === "DRAFT") {
    band = (
      <HomeBand title={t("workerStart")} text={t("workerStartText")} scene={<PlainFacade />}>
        <ButtonLink href="/profile" look="onDusk">
          {t("workerStartAction")}
        </ButtonLink>
      </HomeBand>
    );
  } else if (status === "PENDING_REVIEW" && !waiting) {
    band = <HomeBand title={t("workerPending")} text={t("workerPendingText")} scene={<PlainFacade busy={1 + inProgress} />} />;
  } else if (stopped && !waiting) {
    band = <HomeBand title={t("workerStopped")} text={stopped} scene={<PlainFacade busy={inProgress} />} />;
  } else {
    // Jobs that wait for a suspended worker don't take this news off the page.
    const news = stopped && (
      <>
        <p className="font-semibold">{t("workerStopped")}</p>
        {stopped}
      </>
    );
    band = <HomeBand title={waiting ? t("waiting", { count: waiting }) : t("nothing")} text={news || (waiting ? undefined : t("nothingText"))} scene={<PlainFacade lit={waiting} busy={inProgress} />} />;
  }

  return (
    <>
      {band}
      {(waiting > 0 || inProgress > 0) && (
        <HomeContent>
          {waiting > 0 && (
            <Section title={t("list")}>
              <Rows strong>
                {returned && (
                  <Row
                    href="/profile"
                    mark={<TradeMark code="PROFILE" />}
                    title={t("workerReturned")}
                    light="lit"
                    step={profile?.decisionReason ? profiles("reason", { reason: profile.decisionReason }) : profiles(status)}
                    action={t("workerReturnedAction")}
                  />
                )}
                <RequestRows rows={pageOf(mine).rows} />
                <TenderRows rows={pageOf(tenders.fresh).rows} kind="fresh" />
              </Rows>
              <RestLink of={mine} href="/requests">
                {nav("jobs")}
              </RestLink>
              <RestLink of={tenders.fresh} href="/tenders">
                {nav("tenders")}
              </RestLink>
            </Section>
          )}
          {inProgress > 0 && (
            <Section title={t("others")}>
              <Rows>
                <RequestRows rows={pageOf(rest).rows} />
                <TenderRows rows={pageOf(tenders.sent).rows} kind="sent" />
              </Rows>
              <RestLink of={rest} href="/requests">
                {nav("jobs")}
              </RestLink>
              <RestLink of={tenders.sent} href="/tenders">
                {nav("tenders")}
              </RestLink>
            </Section>
          )}
        </HomeContent>
      )}
    </>
  );
}
