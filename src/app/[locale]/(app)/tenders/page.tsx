import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Empty, Page, Section } from "@/components/shell/page";
import { TenderRows } from "@/components/tenders/rows";
import { ButtonLink } from "@/components/ui/button";
import { pageNumber, Pages } from "@/components/ui/pages";
import { Rows } from "@/components/ui/rows";
import { pageOf } from "@/domain/lists";
import { tendersFor } from "@/server/queries/tenders";
import { isApproved } from "@/server/queries/workers";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tenders"))("title") };
}

export default async function TendersPage({ searchParams }: PageProps<"/[locale]/tenders">) {
  const viewer = await requireViewer("WORKER");
  const [t, approved, tenders] = await Promise.all([getTranslations("tenders"), isApproved(viewer.id), tendersFor(viewer)]);
  // One list in three parts, which can be longer than a page.
  const kinds = ["fresh", "sent", "declined"] as const;
  const page = pageNumber((await searchParams).page);
  const { rows, hasMore } = pageOf(kinds.flatMap((kind) => tenders[kind].map((row) => ({ kind, row }))), page);
  const parts = kinds.map((kind) => ({ kind, rows: rows.filter((item) => item.kind === kind).map(({ row }) => row) })).filter((part) => part.rows.length);
  return (
    <Page title={t("title")}>
      {!approved ? (
        <Empty action={<ButtonLink href="/profile">{t("openProfile")}</ButtonLink>}>{t("notApproved")}</Empty>
      ) : (
        !tenders.fresh.length && <Empty>{t("none")}</Empty>
      )}
      <div className="mt-10 first:mt-0">
        {parts.map(({ kind, rows }) => (
          <Section key={kind} title={t(kind)}>
            <Rows strong={kind === "fresh"}>
              <TenderRows rows={rows} kind={kind} />
            </Rows>
          </Section>
        ))}
      </div>
      <Pages page={page} hasMore={hasMore} link={(toPage) => ({ pathname: "/tenders", query: toPage > 1 ? { page: String(toPage) } : {} })} />
    </Page>
  );
}
