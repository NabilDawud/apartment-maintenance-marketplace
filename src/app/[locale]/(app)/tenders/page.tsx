import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Empty, Page, Section } from "@/components/shell/page";
import { TenderRows } from "@/components/tenders/rows";
import { ButtonLink } from "@/components/ui/button";
import { Rows } from "@/components/ui/rows";
import { isApproved, tendersFor } from "@/server/queries/tenders";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tenders"))("title") };
}

export default async function TendersPage() {
  const viewer = await requireViewer("WORKER");
  const [t, approved, tenders] = await Promise.all([getTranslations("tenders"), isApproved(viewer.id), tendersFor(viewer)]);
  const kinds = (["fresh", "sent", "declined"] as const).filter((kind) => tenders[kind].length);
  return (
    <Page title={t("title")}>
      {!approved ? (
        <Empty action={<ButtonLink href="/profile">{t("openProfile")}</ButtonLink>}>{t("notApproved")}</Empty>
      ) : (
        !tenders.fresh.length && <Empty>{t("none")}</Empty>
      )}
      <div className="mt-10 first:mt-0">
        {kinds.map((kind) => (
          <Section key={kind} title={t(kind)}>
            <Rows strong={kind === "fresh"}>
              <TenderRows rows={tenders[kind]} kind={kind} />
            </Rows>
          </Section>
        ))}
      </div>
    </Page>
  );
}
