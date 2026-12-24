import { getTranslations } from "next-intl/server";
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
import { HomeBand, HomeContent } from "./band";

export async function WorkerHome({ viewer }: { viewer: Viewer }) {
  const [t, profiles, { profile }, jobs, tenders] = await Promise.all([getTranslations("home"), getTranslations("profile"), ownProfile(viewer), openRequests(viewer), tendersFor(viewer)]);
  const status = profile?.status ?? "DRAFT";
  const mine = jobs.filter((job) => job.mine);
  const rest = jobs.filter((job) => !job.mine);
  const returned = status === "CHANGES_REQUESTED" || status === "REJECTED";
  const waiting = mine.length + tenders.fresh.length + (returned ? 1 : 0);
  const inProgress = rest.length + tenders.sent.length;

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
  } else if (status === "SUSPENDED" && !waiting) {
    band = <HomeBand title={profiles("SUSPENDED")} text={profile?.decisionReason ? profiles("reason", { reason: profile.decisionReason }) : profiles("SUSPENDEDText")} scene={<PlainFacade busy={inProgress} />} />;
  } else {
    band = <HomeBand title={waiting ? t("waiting", { count: waiting }) : t("nothing")} text={waiting ? undefined : t("nothingText")} scene={<PlainFacade lit={waiting} busy={inProgress} />} />;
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
                <RequestRows rows={mine} />
                <TenderRows rows={tenders.fresh} kind="fresh" />
              </Rows>
            </Section>
          )}
          {inProgress > 0 && (
            <Section title={t("others")}>
              <Rows>
                <RequestRows rows={rest} />
                <TenderRows rows={tenders.sent} kind="sent" />
              </Rows>
            </Section>
          )}
        </HomeContent>
      )}
    </>
  );
}
