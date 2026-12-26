import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PersonRows } from "@/components/people/rows";
import { Filters } from "@/components/shell/filters";
import { Empty, Page } from "@/components/shell/page";
import { Search } from "@/components/shell/search";
import { pageNumber, Pages } from "@/components/ui/pages";
import { Rows } from "@/components/ui/rows";
import { listPeople, lists, type List } from "@/server/queries/people";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("people"))("title") };
}

export default async function PeoplePage({ searchParams }: PageProps<"/[locale]/people">) {
  const viewer = await requireViewer("SUPER_ADMIN");
  const [t, query] = await Promise.all([getTranslations("people"), searchParams]);
  const show = lists.find((list) => list === query.show) ?? "all";
  const search = typeof query.search === "string" ? query.search : "";
  const page = pageNumber(query.page);
  const { rows, hasMore } = await listPeople(viewer, { search, show, page });

  const link = (list: List, toPage = 1) => ({
    pathname: "/people",
    query: { ...(search ? { search } : {}), ...(list === "all" ? {} : { show: list }), ...(toPage > 1 ? { page: String(toPage) } : {}) },
  });

  return (
    <Page title={t("title")}>
      <Search href="/people" label={t("search")} search={search} keep={show === "all" ? {} : { show }} />
      <Filters label={t("title")} filters={lists.map((list) => ({ href: link(list), label: t(`lists.${list}`), active: list === show }))} />
      {rows.length ? (
        <Rows>
          <PersonRows rows={rows} />
        </Rows>
      ) : (
        <Empty>{t(show === "stopped" && !search ? "noneStopped" : "none")}</Empty>
      )}
      <Pages page={page} hasMore={hasMore} link={(toPage) => link(show, toPage)} />
    </Page>
  );
}
